import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DEFAULT_EXPORT_PROFILES as DEFAULTS } from '../../../src/pandoc/core/settings/defaultProfiles';
import type { PandocExportModal } from '../../../src/pandoc/gui/obsidian/modals/PandocExportModal';
import { chooseFromMenu, openExportDialog, type } from './exportDialogFixture';
import { clickButton, createRunResult, recordNotices, recordQuestions } from './guiFixture';

describe('PandocExportModal', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('updates the list of problems while the options are edited', async () => {
        const { ui } = await openExportDialog({ preset: 'pdf' });
        ui.showAll();
        ui.showPage('document');
        expect(ui.problems()).toEqual([]);

        type(ui.control('Table of contents depth'), '1.5');
        expect(ui.problems()).toEqual(['Enter a whole number for --toc-depth.']);
        expect(ui.option('Table of contents depth').textContent).toContain('Enter a whole number');
        expect(ui.texts('.pem-export-views .pem-export-count')).toEqual(['1 to correct']);
        ui.showSimple();
        expect(ui.problems()).toEqual(['Enter a whole number for --toc-depth.']);

        ui.showAll();
        type(ui.control('Table of contents depth'), '2');
        expect(ui.problems()).toEqual([]);
    });

    it('shows the command which the export runs, without filters for syntax which the note does not have', async () => {
        const { ui, runExport } = await openExportDialog({ source: '{::P1} text' });
        const command = ui.command();
        const { args } = runExport.mock.calls[0][0];

        for (const text of [command, args.join(' ')]) {
            expect(text).toContain('CustomLabelList.lua');
            expect(text).not.toContain('FencedDivExtendedSyntax.lua');
        }
    });

    it('keeps the value field while a value is typed into it', async () => {
        const { ui } = await openExportDialog();
        ui.showAll();
        ui.showPage('advanced');
        ui.showPage('document');
        const value = ui.control('Table of contents depth');
        expect(value.type).toBe('number');
        value.focus();
        type(value, '2');
        await jest.advanceTimersByTimeAsync(200);

        expect(document.activeElement).toBe(value);
        expect(ui.option('Table of contents depth').classList).toContain('is-set');
    });

    it('formats the citations of the note, and shows the options for them in the command', async () => {
        const { modal, runExport, settings, ui } = await openWithCitation('');
        expect(ui.command()).toContain('--citeproc');
        expect(ui.command()).toContain('--bibliography /vault/library.bib');
        expect(runExport.mock.calls[0][0].args).toContain('--citeproc');

        const styleButton = () => ui.find('.pem-pandoc-style-picker-button')!;
        styleButton().click();
        await jest.advanceTimersByTimeAsync(0);
        ui.all('[role=option]').find(({ textContent }) => textContent?.startsWith('IEEE'))!.click();
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toContain('csl/ieee.csl');
        expect(document.activeElement).toBe(styleButton());
        expect(settings.citations.style).toBe('');

        modal.contentEl.querySelector<HTMLInputElement>('[data-control=switch]')!.click();
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).not.toContain('--citeproc');
        expect(runExport.mock.lastCall![0].args).not.toContain('--citeproc');
    });

    it('lists the options for the citations like all others', async () => {
        const { ui } = await openWithCitation('');
        ui.showAll();
        expect(ui.control('References file').value).toBe('/vault/library.bib');
        expect(ui.control('Format citations').checked).toBe(true);

        ui.toggle('Format citations');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).not.toContain('--citeproc');
        expect(ui.option('References file')).toBeUndefined();
        expect(ui.control('Format citations').checked).toBe(false);
        ui.toggle('Format citations');
        ui.toggle('Format citations');
        ui.toggle('Format citations');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toContain('--citeproc');
        ui.toggle('Format citations');
        await jest.advanceTimersByTimeAsync(1000);

        ui.click('Bring back removed options of the plugin');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toContain('--citeproc');
        expect(ui.option('References file')).toBeDefined();
    });

    it('shows in “All options” what is used for the note', async () => {
        const { settings, ui } = await openWithCitation('${pluginDir}/csl/ieee.csl');
        ui.showAll();
        ui.showPage('citations');
        expect(ui.control('Format citations').checked).toBe(true);
        expect(ui.control('Citation style').value).toMatch(/csl\/ieee\.csl$/);
        expect(ui.control('References file').value).toBe('/vault/library.bib');

        ui.toggle('Format citations');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.control('Format citations').checked).toBe(false);
        expect(ui.command()).not.toContain('citeproc');
        expect(ui.control('Citation style').placeholder).toBe('Chicago');
        ui.toggle('Format citations');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toContain('--citeproc');
        expect(settings.citations.style).toBe('${pluginDir}/csl/ieee.csl');
    });

    it('asks in the dialog what to do if the style is gone', async () => {
        const { runExport, ui } = await openWithCitation('/home/gone.csl');
        expect(ui.find('.pem-pandoc-preview-body')!.textContent).toContain('The file “gone.csl” is gone.');
        expect(runExport).not.toHaveBeenCalled();

        ui.showAll();
        ui.click('Choose another style');
        await jest.advanceTimersByTimeAsync(0);
        expect(ui.find('[role=listbox]')).not.toBeNull();
        ui.click('Use the default');
        await jest.advanceTimersByTimeAsync(1000);
        expect(runExport.mock.calls[0][0].args).toContain('csl=false');
    });

    it('warns above both views of characters which the PDF will lack, and changes the engine', async () => {
        const { ui } = await openExportDialog({ source: '$速度$', preset: 'pdf' });
        const warning = () => ui.find('.pem-export-warnings')!.textContent;
        expect(warning()).toContain('This PDF is made with LuaLaTeX.');

        ui.click('Use XeLaTeX');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toContain('--pdf-engine=xelatex');
        expect(warning()).toContain('Some characters will be missing in the PDF.');
        ui.showAll();
        expect(warning()).toContain('Some characters will be missing in the PDF.');

        ui.click('Use LuaLaTeX');
        await jest.advanceTimersByTimeAsync(1000);
        expect(warning()).toBe('');
        ui.chooseType('word');
        await jest.advanceTimersByTimeAsync(1000);
        expect(warning()).toBe('');
    });

    it('keeps the place in the options, but not for another type of file', async () => {
        const { ui } = await openExportDialog();
        const body = ui.find('.pem-export-options-body')!;
        body.scrollTop = 40;
        ui.toggle('Table of contents');
        expect(body.scrollTop).toBe(40);
        ui.chooseType('pdf');
        expect(body.scrollTop).toBe(0);
    });

    it('does not run Pandoc after it was closed', async () => {
        const { answer } = recordQuestions();
        const { modal, runExport, ui } = await openExportDialog();
        const runs = runExport.mock.calls.length;

        ui.toggle('Table of contents');
        await jest.advanceTimersByTimeAsync(60);
        modal.close();
        await answer('Discard');
        expect(modal.contentEl.childElementCount).toBe(0);
        await jest.advanceTimersByTimeAsync(5000);

        expect(runExport).toHaveBeenCalledTimes(runs);
    });

    it('does not run a queued preview after it was closed', async () => {
        const { answer } = recordQuestions();
        const finishRuns: Array<() => void> = [];
        const { modal, runExport, ui } = await openExportDialog({
            run: () => new Promise(resolve => {
                finishRuns.push(() => resolve(createRunResult()));
            })
        });
        expect(runExport).toHaveBeenCalledTimes(1);

        ui.toggle('Table of contents');
        await jest.advanceTimersByTimeAsync(5000);
        modal.close();
        await answer('Discard');
        expect(modal.contentEl.childElementCount).toBe(0);
        finishRuns.forEach(finish => finish());
        await jest.advanceTimersByTimeAsync(5000);

        expect(runExport).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['closes the dialog', (modal: PandocExportModal) => modal.close()],
        ['stops it', (modal: PandocExportModal) => clickButton(modal.contentEl, 'Stop')]
    ])('ends the process of a preview when the user %s', async (_name, end) => {
        const { modal, runExport } = await openExportDialog({ run: () => new Promise(() => undefined) });
        const [{ signal }] = runExport.mock.calls[0];
        expect(signal?.aborted).toBe(false);

        end(modal);

        expect(signal?.aborted).toBe(true);
    });

    it('cancels a running export with the dialog', async () => {
        const { runExport, ui } = await openExportDialog();
        runExport.mockImplementation(() => new Promise(() => undefined));
        ui.click('Export');
        await jest.advanceTimersByTimeAsync(0);
        const [{ signal }] = runExport.mock.lastCall!;
        expect(signal?.aborted).toBe(false);

        ui.click('Cancel');

        expect(signal?.aborted).toBe(true);
    });

    it('closes after an export, even if the program which opens the file hangs', async () => {
        const openOutput = jest.fn(() => new Promise<never>(() => undefined));
        const { modal, ui } = await openExportDialog({ desktop: { openOutput }, settings: { afterExport: 'open' } });
        ui.click('Export');
        await jest.advanceTimersByTimeAsync(0);

        expect(openOutput).toHaveBeenCalledWith('/vault/Papers/note.docx');
        expect(modal.contentEl.childElementCount).toBe(0);
    });

    it('asks for the name of the output file if only that is empty', async () => {
        const { ui } = await openExportDialog();
        ui.showAll();

        type(ui.find<HTMLInputElement>('.pem-pandoc-output-file-name-input')!, '');

        expect(ui.problems()).toEqual(['Choose where to save the file.']);
        expect(ui.command()).not.toContain(' -o ');
    });

    it('asks before it deletes a preset', async () => {
        const { questions, answer } = recordQuestions();
        const own = { id: 'report', name: 'Report', type: 'pandoc' as const, extension: '.docx', from: 'markdown', to: 'docx' };
        const { settings, ui } = await openExportDialog({ preset: 'report', settings: { profiles: [own, ...DEFAULTS] } });
        const ids = () => settings.profiles.map(({ id }) => id);

        ui.click('Preset actions');
        chooseFromMenu('Delete');
        expect(questions[0].contentEl.textContent).toContain('“Report”');
        await answer('Cancel');
        expect(ids()).toContain('report');

        ui.click('Preset actions');
        chooseFromMenu('Delete');
        await answer('Delete');
        await jest.advanceTimersByTimeAsync(0);
        expect(ids()).toEqual(DEFAULTS.map(({ id }) => id));
        expect(ui.find('[data-tile="word"]')!.getAttribute('aria-pressed')).toBe('true');
    });

    describe('with unsaved changes', () => {
        const openChanged = async () => {
            const opened = await openExportDialog();
            opened.ui.toggle('Table of contents');
            const isSaved = () => JSON.stringify(opened.settings.profiles).includes('"--toc"');
            return { ...opened, isSaved };
        };

        it.each([
            ['Keep editing', true, false],
            ['Discard', false, false],
            ['Save', false, true]
        ])('asks before it closes: %s', async (choice, staysOpen, saves) => {
            const { questions, answer } = recordQuestions();
            const { modal, isSaved } = await openChanged();

            modal.close();
            modal.close();
            expect(questions).toHaveLength(1);
            expect(questions[0].contentEl.textContent).toContain('“DOCX”');
            await answer(choice);
            await jest.advanceTimersByTimeAsync(0);

            expect(modal.contentEl.childElementCount > 0).toBe(staysOpen);
            expect(isSaved()).toBe(saves);
        });

        it('stays open if they cannot be saved', async () => {
            const notices = recordNotices();
            const { answer } = recordQuestions();
            const { modal, ui } = await openChanged();
            ui.showAll();
            ui.showPage('document');
            type(ui.control('Table of contents depth'), '1.5');

            modal.close();
            await answer('Save');
            await jest.advanceTimersByTimeAsync(0);

            expect(notices).toEqual(['Before the preset can be saved:\n• DOCX: Enter a whole number for --toc-depth.']);
            expect(modal.contentEl.childElementCount).toBeGreaterThan(0);
        });

        it('offers to save them after an export, instead of a question', async () => {
            const notices = recordNotices();
            const { questions } = recordQuestions();
            const { modal, isSaved, ui } = await openChanged();

            ui.click('Export');
            await jest.advanceTimersByTimeAsync(100);

            expect(questions).toEqual([]);
            expect(modal.contentEl.childElementCount).toBe(0);
            expect(isSaved()).toBe(false);
            const notice = notices.find(content => typeof content !== 'string' && /only used/.test(content.textContent!));
            clickButton(notice as DocumentFragment, 'Save to preset');
            expect(isSaved()).toBe(true);
        });
    });

    it('goes on after Pandoc was installed, without being opened again', async () => {
        let isInstalled = false;
        const { modal, runExport, ui } = await openExportDialog({
            system: { findProgram: async name => isInstalled ? name : undefined }
        });
        expect(modal.contentEl.textContent).toContain('Pandoc is needed to export.');
        expect(runExport).not.toHaveBeenCalled();

        isInstalled = true;
        ui.click('Check again');
        await jest.advanceTimersByTimeAsync(1000);

        expect(runExport).toHaveBeenCalledTimes(1);
        expect(modal.contentEl.textContent).not.toContain('Pandoc is needed to export.');
    });

    it('lets the user choose a font for a Chinese PDF, and remembers it', async () => {
        const { modal, runExport, settings, ui: { command } } = await openExportDialog({ source: '中文', preset: 'pdf' });
        expect(command()).toContain('--pdf-engine=xelatex');
        expect(command()).toContain('CJKmainfont=First Han');

        modal.contentEl.querySelector<HTMLButtonElement>('.pem-pandoc-font-picker-button')!.click();
        await jest.advanceTimersByTimeAsync(0);
        const options = Array.from(modal.contentEl.querySelectorAll<HTMLElement>('[role="option"]'));
        expect(options.map(option => option.textContent)).toEqual(['First Han中文', 'Second Han中文']);
        options[1].click();
        await jest.advanceTimersByTimeAsync(1000);

        expect(settings.pdfFonts).toEqual({ 'zh-Hans': 'Second Han' });
        expect(command()).toContain('CJKmainfont=Second Han');
        expect(runExport.mock.lastCall![0].args).toContain('CJKmainfont=Second Han');
    });

    it('has no font picker for other files and notes', async () => {
        for (const [source, preset] of [['中文', 'docx'], ['Text', 'pdf']]) {
            const { modal } = await openExportDialog({ source, preset });
            expect(modal.contentEl.querySelector('.pem-pandoc-font-picker')).toBeNull();
        }
    });
});

/** Opens the dialog for a note which cites a source from the list in the settings. */
function openWithCitation(style: string) {
    const files: Record<string, string> = { '/vault/library.bib': '@book{rudin, title={x}}' };
    const source = 'By [@rudin].';
    return openExportDialog({
        source,
        system: { exists: async path => path in files, readText: async path => files[path] ?? source },
        settings: { citations: { bibliography: '${vaultDir}/library.bib', style, styleFiles: [] } }
    });
}
