import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DEFAULT_EXPORT_PROFILES } from '../../../../src/pandoc/core/settings/defaultProfiles';
import { PandocExportModal } from '../../../../src/pandoc/gui/obsidian/modals/PandocExportModal';
import { PresetEditorModal } from '../../../../src/pandoc/gui/obsidian/presetEditor/presetEditorModal';
import { chooseFromMenu, createExportDialogDriver, menuTitles, openExportDialog, type } from '../exportDialogFixture';
import { createRunResult, recordNotices, recordQuestions } from '../guiFixture';

describe('the export dialog for people who do not know Pandoc', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    describe('types of files', () => {
        it('has a tile for the usual ones, and shows what they need', async () => {
            const { modal, runExport, ui } = await openExportDialog();
            const chosen = () => ui.all('.pem-export-tile[aria-pressed="true"]').map(({ dataset }) => dataset.tile);
            const labels = () => ui.texts('.pem-export-setting-name');
            expect(modal.titleEl.textContent).toBe('Export “note”');
            expect(ui.texts('.pem-export-tile-name')).toEqual(['Word', 'PDF', 'Web page', 'Slides', 'More']);
            expect(chosen()).toEqual(['word']);
            expect(labels()).toEqual(['Look', 'Title', 'Table of contents', 'Numbered headings', 'After the export']);

            ui.chooseType('pdf');
            await jest.advanceTimersByTimeAsync(1000);
            expect(chosen()).toEqual(['pdf']);
            expect(labels()).toEqual(
                ['Paper size', 'Margins', 'Text size', 'Table of contents', 'Numbered headings', 'After the export']
            );
            expect(ui.texts('.pem-export-extension')).toEqual(['.pdf']);
            expect(runExport.mock.lastCall![0].args).toContain('--pdf-engine=pdflatex');
        });

        it('has three kinds of slides, and remembers the last one', async () => {
            const { ui } = await openExportDialog();
            const kinds = () => ui.all('.pem-export-kind input') as HTMLInputElement[];
            ui.chooseType('slides');
            expect(ui.texts('.pem-export-kind-name')).toEqual(['PowerPoint', 'PDF slides', 'Web slides']);
            expect(kinds().map(({ checked }) => checked)).toEqual([true, false, false]);

            kinds()[1].click();
            await jest.advanceTimersByTimeAsync(0);
            expect(kinds()[1].checked).toBe(true);
            expect(ui.command()).toMatch(/-t beamer .*\.pdf.*--pdf-engine=/);
            ui.chooseType('word');
            ui.chooseType('slides');
            expect(kinds()[1].checked).toBe(true);
        });

        it('has the others in a menu, with the commands of the user', async () => {
            const command = {
                id: 'own', name: 'My script', type: 'custom' as const, extension: '.txt', commandTemplate: 'cat', shell: true as const
            };
            const { ui } = await openExportDialog({ settings: { profiles: [...DEFAULT_EXPORT_PROFILES, command] } });
            ui.chooseType('more');
            expect(menuTitles()).toEqual(expect.arrayContaining(['Documents', 'E-book', 'Text', 'Your commands', 'My script']));

            chooseFromMenu('E-book');
            expect(ui.texts('.pem-export-tile-name')[4]).toBe('E-book');
            expect(ui.texts('.pem-export-extension')).toEqual(['.epub']);
            ui.chooseType('more');
            chooseFromMenu('My script');
            expect(ui.find('.pem-export-simple')!.textContent).toContain('This preset runs your own command');
            expect(ui.command()).toBe('cat');
        });
    });

    describe('plain options', () => {
        it('change the command, and only what they stand for', async () => {
            const { ui } = await openExportDialog({ preset: 'pdf' });
            const before = ui.command();
            ui.select('Paper size', 'A4');
            ui.toggle('Numbered headings');
            expect(ui.command()).toContain('--variable=papersize=a4 --number-sections');

            ui.select('Paper size', 'Automatic');
            ui.toggle('Numbered headings');
            expect(ui.command()).toBe(before);
        });

        it('take a file, and show its name', async () => {
            const chooseFile = jest.fn<() => Promise<string | undefined>>(async () => undefined);
            const { ui } = await openExportDialog({ desktop: { chooseFile } });
            ui.select('Look', 'Like another Word file…');
            await jest.advanceTimersByTimeAsync(0);
            expect(ui.valueOf('Look')).toBe('Standard');

            chooseFile.mockResolvedValue('/files/Institute.docx');
            ui.select('Look', 'Like another Word file…');
            await jest.advanceTimersByTimeAsync(0);
            expect(ui.valueOf('Look')).toBe('Like “Institute.docx”');
            expect(ui.command()).toContain('--reference-doc=/files/Institute.docx');
        });

        it('keep the focus when they are drawn anew', async () => {
            const { ui } = await openExportDialog();
            ui.control('Title').focus();
            ui.select('Title', 'Name of the note');
            expect(document.activeElement).toBe(ui.control('Title'));
        });
    });

    it('has one choice for what happens after an export, which a preset can have for itself', async () => {
        const [docx] = DEFAULT_EXPORT_PROFILES.filter(({ id }) => id === 'docx');
        const { settings, ui } = await openExportDialog({
            settings: { profiles: [docx, { ...docx, id: 'own', name: 'Own', afterExport: 'open' }] }
        });
        ui.select('After the export', 'Show it in its folder');
        expect(settings.afterExport).toBe('folder');

        ui.control<HTMLSelectElement>('Preset').value = 'own';
        ui.control('Preset').dispatchEvent(new Event('change'));
        expect(ui.valueOf('After the export')).toBe('Open the file');
        ui.select('After the export', 'Show a message');
        expect(settings.afterExport).toBe('folder');
        expect(ui.find('.pem-export-preset-mark')!.textContent).toBe('Not saved');
    });

    describe('presets', () => {
        it('are hidden until they matter', async () => {
            const { ui } = await openExportDialog();
            const bar = () => ui.find('.pem-export-presets')!;
            expect(bar().childElementCount).toBe(0);

            ui.toggle('Table of contents');
            expect(ui.texts('.pem-export-presets button')).toEqual(['Undo changes', 'Save as preset…']);
            ui.click('Undo changes');
            expect(bar().childElementCount).toBe(0);
            expect(ui.control('Table of contents').checked).toBe(false);
        });

        it('are saved under a new name, while the built-in one stays as it was', async () => {
            const { saveSettings, settings, ui } = await openExportDialog();
            const [docx] = DEFAULT_EXPORT_PROFILES.filter(({ id }) => id === 'docx');
            ui.toggle('Table of contents');
            ui.click('Save as preset…');
            const name = ui.find<HTMLInputElement>('.pem-export-presets input')!;
            expect(document.activeElement).toBe(name);
            name.value = 'Lab report';
            name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            await jest.advanceTimersByTimeAsync(0);

            expect(saveSettings).toHaveBeenCalled();
            expect(settings.profiles.find(({ id }) => id === 'docx')).toEqual(docx);
            expect(settings.profiles.find(preset => preset.name === 'Lab report')).toMatchObject({ extraArgs: ['--toc'] });
            expect(ui.valueOf('Preset')).toBe('Lab report');
            expect(ui.find('.pem-export-preset-mark')).toBeNull();
        });

        it('are renamed, copied and restored in their menu', async () => {
            const { settings, ui } = await openExportDialog();
            const names = () => settings.profiles.map(({ name }) => name);
            const act = async (title: string) => {
                ui.click('Preset actions');
                chooseFromMenu(title);
                await jest.advanceTimersByTimeAsync(0);
            };
            ui.toggle('Table of contents');
            ui.click('Save as preset…');
            ui.find<HTMLInputElement>('.pem-export-presets input')!.value = 'Report';
            ui.click('Save');
            await jest.advanceTimersByTimeAsync(0);

            await act('Duplicate');
            expect(names()).toContain('Report copy');
            await act('Rename…');
            ui.find<HTMLInputElement>('.pem-export-presets input')!.value = 'Letter';
            ui.click('Save');
            await jest.advanceTimersByTimeAsync(0);
            expect(names()).toContain('Letter');
            expect(names()).not.toContain('Report copy');

            ui.control<HTMLSelectElement>('Preset').value = 'docx';
            ui.control('Preset').dispatchEvent(new Event('change'));
            ui.toggle('Table of contents');
            await act('Save changes');
            expect(settings.profiles.find(({ id }) => id === 'docx')).toMatchObject({ extraArgs: ['--toc'] });
            await act('Restore built-in version');
            expect(ui.control('Table of contents').checked).toBe(false);
        });

        it('keeps what is changed while the preset is still being saved', async () => {
            const docx = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'docx')!;
            const own = { ...docx, id: 'own', name: 'Own', extraArgs: ['--toc'] } as never;
            const { saveSettings, settings, ui } = await openExportDialog({
                preset: 'own', settings: { profiles: [...DEFAULT_EXPORT_PROFILES, own] }
            });
            const save = () => {
                ui.click('Preset actions');
                chooseFromMenu('Save changes');
            };
            let finish = () => undefined as void;
            saveSettings.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(undefined); }));
            ui.toggle('Numbered headings');
            save();
            ui.toggle('Table of contents');
            expect(ui.command()).not.toContain('--toc');
            save();
            finish();
            await jest.advanceTimersByTimeAsync(1000);
            expect(settings.profiles.find(({ id }) => id === 'own')).toMatchObject({ extraArgs: ['--number-sections'] });
        });
    });

    describe('the footer', () => {
        it('names the file and its folder, without changing the preset', async () => {
            const chooseFolder = async () => '/exports';
            const { runExport, settings, ui } = await openExportDialog({ desktop: { chooseFolder } });
            expect([ui.name().value, ...ui.texts('.pem-export-extension, .pem-export-folder-name')])
                .toEqual(['note', '.docx', 'Papers']);

            type(ui.name(), 'Essay.docx');
            ui.click('Folder: /vault/Papers');
            expect(menuTitles()).toEqual(['Folder of the note: Papers', 'Vault', 'Choose another folder…']);
            chooseFromMenu('Choose another folder…');
            await jest.advanceTimersByTimeAsync(0);
            expect(ui.texts('.pem-export-folder-name')).toEqual(['exports']);
            ui.click('Export');
            await jest.advanceTimersByTimeAsync(0);

            expect(runExport.mock.lastCall![0].args).toContain('/exports/Essay.docx');
            expect(settings.profiles).toEqual(DEFAULT_EXPORT_PROFILES);
        });

        it('says why there cannot be a file with this name', async () => {
            const { runExport, ui } = await openExportDialog();
            const runs = runExport.mock.calls.length;
            type(ui.name(), 'a/b');
            expect(ui.texts('.pem-export-footer-problem')).toEqual(['The name of a file cannot contain /']);
            expect(ui.texts('.pem-export-folder-name')).toEqual(['Papers']);
            ui.click('Export');
            await jest.advanceTimersByTimeAsync(1000);

            expect(runExport).toHaveBeenCalledTimes(runs);
            expect(ui.texts('.pem-export-strip')[0]).toContain('The name of a file cannot contain /');
        });
    });

    describe('an export', () => {
        it('can be cancelled while it runs', async () => {
            const { runExport, ui } = await openExportDialog();
            runExport.mockImplementation(() => new Promise(() => undefined));
            ui.click('Export');
            await jest.advanceTimersByTimeAsync(0);
            expect(ui.button('Exporting…').disabled).toBe(true);

            ui.click('Cancel export');
            expect(runExport.mock.lastCall![0].signal?.aborted).toBe(true);
        });

        it('goes on with a notice when the dialog is closed', async () => {
            const notices = recordNotices();
            const { modal, runExport, ui } = await openExportDialog();
            runExport.mockImplementation(() => new Promise(() => undefined));
            ui.click('Export');
            await jest.advanceTimersByTimeAsync(0);
            modal.close();

            expect(notices).toHaveLength(1);
            expect((notices[0] as DocumentFragment).textContent).toContain('Exporting with Pandoc');
            expect(runExport.mock.lastCall![0].signal?.aborted).toBe(false);
        });

        it('says above the footer why it has failed, and leaves the dialog open', async () => {
            const { modal, runExport, ui } = await openExportDialog();
            runExport.mockResolvedValue(createRunResult({ ok: false, stderr: 'Error: broken' }));
            ui.click('Export');
            await jest.advanceTimersByTimeAsync(0);

            const strip = ui.find('.pem-export-strip.is-error')!;
            expect(strip.textContent).toContain('broken');
            expect(ui.button('Export').disabled).toBe(false);
            expect(modal.contentEl.childElementCount).toBeGreaterThan(0);
            ui.click('Close message');
            expect(ui.find('.pem-export-strip')).toBeNull();
        });
    });

    it('opens the editor of all presets when the changes are saved or dropped', async () => {
        const { answer, questions } = recordQuestions();
        const { modal, ui } = await openExportDialog({ preset: 'latex', settings: { profiles: [
            ...DEFAULT_EXPORT_PROFILES, { ...DEFAULT_EXPORT_PROFILES[0], id: 'own', name: 'Own', to: 'latex' } as never
        ] } });
        const openEditor = jest.spyOn(PresetEditorModal.prototype, 'open');
        const openExport = jest.spyOn(PandocExportModal.prototype, 'open');
        ui.toggle('Numbered headings');
        ui.click('Preset actions');
        chooseFromMenu('Manage presets…');
        expect(questions).toHaveLength(1);
        await answer('Discard');
        await jest.advanceTimersByTimeAsync(0);

        expect(modal.contentEl.childElementCount).toBe(0);
        const [opened] = openEditor.mock.contexts as PresetEditorModal[];
        const editor = createExportDialogDriver(opened);
        expect(editor.control('Name of the preset').value).toBe('LaTeX');

        // The editor leads back to the export, with the preset which was selected there.
        editor.find('[data-preset="own"]')!.click();
        editor.click('Cancel');
        await jest.advanceTimersByTimeAsync(1000);
        const again = createExportDialogDriver(openExport.mock.contexts[0] as PandocExportModal);
        expect(again.valueOf('Preset')).toBe('Own');
    });
});
