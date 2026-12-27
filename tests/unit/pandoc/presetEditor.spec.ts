import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Modal } from 'obsidian';

import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PresetEditorModal } from '../../../src/pandoc/gui/obsidian/presetEditor/presetEditorModal';
import type { PresetEditorOptions } from '../../../src/pandoc/gui/obsidian/presetEditor/presetEditorModal';
import type { ExportProfile, PandocRunRequest } from '../../../src/pandoc/core/export/types';
import type { PandocSystemPort } from '../../../src/pandoc/core/ports';
import { chooseFromMenu, createExportDialogDriver, menuTitles, type } from './exportDialogFixture';
import { createApp, createDependencies, createRunResult, createSystem, recordNotices, recordQuestions } from './guiFixture';

const OWN: ExportProfile = {
    id: 'own', name: 'Lab report', type: 'pandoc', extension: '.docx', from: 'markdown', to: 'docx', extraArgs: ['--toc']
};
const COMMAND: ExportProfile = {
    id: 'command', name: 'My tool', type: 'custom', extension: '.txt', commandTemplate: 'tool ${currentPath}'
};

describe('the editor of the presets', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('lists the presets by their type of file, and starts with the last one', async () => {
        const { rows, ui } = await openEditor([OWN, COMMAND]);
        expect(ui.texts('.pem-preset-rows h3')).toEqual(['Documents', 'Slides', 'Your commands']);
        expect(rows()).toEqual([
            'DOCXWord', 'Lab reportWord', 'PDF', 'PPTXPowerPoint', 'My tool'
        ]);
        expect(ui.control('Name of the preset').value).toBe('Lab report');
        expect(ui.find('.pem-preset-row[aria-current="true"]')!.dataset.preset).toBe('own');
    });

    it('asks Pandoc for its version once when it opens', async () => {
        const runProcess = jest.fn(async (_request: PandocRunRequest) => createRunResult({ stdout: 'pandoc 3.14' }));
        await openEditor([OWN], {}, undefined, createSystem({ runProcess }));

        expect(runProcess.mock.calls.filter(([{ args }]) => args.includes('--version'))).toHaveLength(1);
    });

    it('has the same options as the export dialog, without those of one note', async () => {
        const { ui } = await openEditor([OWN]);
        expect(ui.texts('.pem-export-views button')).toEqual(['Simple', 'All options']);
        expect(ui.control('Table of contents').checked).toBe(true);
        expect(ui.button('Preset actions')).toBeDefined();
        expect(ui.find('.pem-export-presets')).toBeNull();
        expect(ui.button('Show preview')).toBeUndefined();

        ui.toggle('Table of contents');
        ui.showAll();
        expect(ui.command()).not.toContain('--toc');
        ui.search('columns');
        expect(ui.texts('.pem-export-option-name')).not.toEqual([]);
        ui.find('[data-preset="pptx"]')!.click();
        ui.showSimple();
        expect(ui.find('.pem-export-kinds')).toBeNull();
    });

    it('saves everything at once, and says before what is not saved', async () => {
        const { modal, settings, ui } = await openEditor([OWN]);
        expect(ui.button('Save').disabled).toBe(true);

        type(ui.control('Name of the preset'), 'Report');
        expect(ui.find('[data-preset="own"] .pem-preset-mark')).not.toBeNull();
        ui.find('[data-preset="pdf"]')!.click();
        ui.toggle('Numbered headings');
        expect(ui.find('.pem-preset-status')!.textContent).toBe('2 presets not saved');
        expect(settings.profiles.map(({ name }) => name)).toContain('Lab report');

        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(settings.profiles.map(({ name }) => name)).toContain('Report');
        expect(settings.profiles.find(({ id }) => id === 'pdf')).toMatchObject({ extraArgs: expect.arrayContaining(['--number-sections']) });
        expect(modal.contentEl.childElementCount).toBe(0);
    });

    it('saves once, even if “Save” is clicked twice', async () => {
        const onClosed = jest.fn();
        const saveSettings = jest.fn(async () => undefined);
        const { ui } = await openEditor([OWN], { onClosed }, saveSettings);
        type(ui.control('Name of the preset'), 'Report');
        ui.click('Save');
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(saveSettings).toHaveBeenCalledTimes(1);
        expect(onClosed.mock.calls).toEqual([['own']]);
    });

    it('says why the presets could not be saved', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const notices = recordNotices();
        const saveSettings = jest.fn(async () => {
            throw new Error('The disk is full.');
        });
        const { ui } = await openEditor([OWN], {}, saveSettings);
        type(ui.control('Name of the preset'), 'Report');
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);

        expect(notices).toEqual(['The presets could not be saved: The disk is full.']);
    });

    it('goes on after it has closed, when Obsidian has given the focus back to where it was', async () => {
        const steps: string[] = [];
        const close = Modal.prototype.close;
        jest.spyOn(Modal.prototype, 'close').mockImplementation(function (this: Modal) {
            close.call(this);
            steps.push('closed');
        });
        const { modal } = await openEditor([OWN], { onClosed: id => steps.push(`next ${id}`) });

        modal.close();
        modal.close();

        expect(steps).toEqual(['closed', 'next own']);
    });

    it('starts a new preset from a type of file, and asks for its name', async () => {
        const { rows, ui } = await openEditor([OWN]);
        ui.click('New preset');
        expect(menuTitles().slice(0, 4)).toEqual(['Documents', 'Word', 'PDF', 'Web page']);
        expect(menuTitles()).not.toContain('Your command');
        chooseFromMenu('E-book');

        const name = ui.control('Name of the preset');
        expect(document.activeElement).toBe(name);
        expect([name.value, name.selectionStart, name.selectionEnd]).toEqual(['New preset', 0, 10]);
        type(name, 'Novel');
        expect(document.activeElement).toBe(name);
        expect(rows()).toContain('NovelE-book');
        expect(ui.command()).toContain('-t epub');
    });

    it('keeps a deleted preset in the list until the changes are saved', async () => {
        const { rows, settings, ui } = await openEditor([OWN]);
        const remove = () => {
            ui.click('Preset actions');
            chooseFromMenu('Delete');
        };
        remove();
        expect(ui.control('Name of the preset').value).toBe('PDF');
        expect(ui.find('.pem-preset-status')!.textContent).toBe('1 preset will be deleted');
        ui.click('Keep Lab report');
        expect(ui.control('Name of the preset').value).toBe('Lab report');
        expect(ui.button('Save').disabled).toBe(true);

        remove();
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(settings.profiles.map(({ id }) => id)).not.toContain('own');
        expect(rows()).toEqual([]);
    });

    it('duplicates, undoes changes, and restores the version of the plugin', async () => {
        const { ui } = await openEditor([OWN]);
        const act = (title: string) => {
            ui.click('Preset actions');
            chooseFromMenu(title);
        };
        ui.toggle('Numbered headings');
        act('Undo changes');
        expect(ui.control('Numbered headings').checked).toBe(false);
        expect(menuTitles()).not.toContain('Restore built-in version');

        act('Duplicate');
        expect(ui.control('Name of the preset').value).toBe('Lab report copy');
        ui.find('[data-preset="docx"]')!.click();
        ui.toggle('Table of contents');
        act('Restore built-in version');
        expect(ui.control('Table of contents').checked).toBe(false);
    });

    it('brings back built-in presets which are gone', async () => {
        const { rows, ui } = await openEditor([OWN]);
        ui.click('Bring back built-in presets');
        expect(rows()).toHaveLength(DEFAULT_EXPORT_PROFILES.length + 1);
        expect(ui.button('Bring back built-in presets').classList.contains('is-hidden')).toBe(true);
    });

    it('sets the citation style of a preset', async () => {
        const { modal, ui } = await openEditor([OWN]);
        const style = () => modal.contentEl.querySelector<HTMLElement>('.pem-pandoc-style-picker-button')!;
        await jest.advanceTimersByTimeAsync(0);
        expect(style().textContent).toBe('That of the note, or of the settings');
        style().click();
        await jest.advanceTimersByTimeAsync(0);
        ui.all('[role="option"]').find(({ textContent }) => textContent!.startsWith('APA'))!.click();
        await jest.advanceTimersByTimeAsync(0);
        expect(ui.command()).toMatch(/--csl=\S*apa/);
        expect(style().textContent).toContain('APA');
    });

    it('lets a preset decide what happens after an export', async () => {
        const { settings, ui } = await openEditor([OWN]);
        expect(ui.valueOf('After the export')).toBe('As chosen last');
        ui.select('After the export', 'Show it in its folder');
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(settings.profiles.find(({ id }) => id === 'own')?.afterExport).toBe('folder');
        expect(settings.afterExport).toBe('open');
    });

    it('edits the command of the user, which has no options', async () => {
        const { settings, ui } = await openEditor([OWN, COMMAND]);
        ui.showAll();
        ui.find('[data-preset="command"]')!.click();
        expect(ui.find('.pem-export-views')!.classList.contains('is-hidden')).toBe(true);

        const text = ui.find<HTMLTextAreaElement>('textarea')!;
        text.value = 'other ${currentPath}';
        text.dispatchEvent(new Event('input'));
        type(ui.control('Extension of the file'), 'md');
        expect(ui.problems()).toEqual(['The command does not run until “Allow this command to run” is on.']);
        expect(ui.find('.pem-export-own-command')!.parentElement!.textContent).toContain('Without this, the export does not start.');
        ui.toggle('Allow this command to run');
        expect(ui.problems()).toEqual([]);
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(settings.profiles.find(({ id }) => id === 'command')).toMatchObject({
            commandTemplate: 'other ${currentPath}', extension: '.md', shell: true
        });
    });

    it('does not mix up what was opened or switched off in different presets', async () => {
        const { settings, ui } = await openEditor([OWN]);
        ui.showAll();
        ui.toggle('Table of contents');
        ui.find('[data-preset="docx"]')!.click();
        expect(ui.option('Table of contents')).toBeUndefined();
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(settings.profiles.find(({ id }) => id === 'docx')).toEqual(DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'docx'));
    });

    it('does not save wrong presets, and asks before it drops changes', async () => {
        const notices = recordNotices();
        const { answer, questions } = recordQuestions();
        const { modal, settings, ui } = await openEditor([OWN]);
        type(ui.control('Name of the preset'), ' docx ');
        expect(ui.problems()).toEqual(['Another preset is already called “docx”. Choose another name.']);
        ui.click('Save');
        await jest.advanceTimersByTimeAsync(0);
        expect(String(notices[0])).toContain('Before the preset can be saved:');

        ui.click('Cancel');
        expect(questions).toHaveLength(1);
        await answer('Discard');
        await jest.advanceTimersByTimeAsync(0);
        expect(modal.contentEl.childElementCount).toBe(0);
        expect(settings.profiles.map(({ name }) => name)).toContain('Lab report');
    });
});

/** Opens the editor with some built-in presets and these, of which the first one was used last. */
async function openEditor(
    own: ExportProfile[],
    options: PresetEditorOptions = {},
    saveSettings = async () => undefined,
    system?: PandocSystemPort
) {
    const builtIn = DEFAULT_EXPORT_PROFILES.filter(({ id }) => ['docx', 'pdf', 'pptx'].includes(id));
    const settings = normalizePandocExportSettings({
        enabled: true, presetsVersion: 99, profiles: [...builtIn, ...own], lastExportProfileId: own[0].id
    });
    const modal = new PresetEditorModal({
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' } as never,
        settings: { pandocExport: settings },
        saveSettings
    }, createDependencies(system ? { system } : {}), options);
    document.body.appendChild(modal.containerEl);
    modal.open();
    await jest.advanceTimersByTimeAsync(0);
    const ui = createExportDialogDriver(modal);

    return { modal, rows: () => ui.texts('.pem-preset-row'), settings, ui };
}
