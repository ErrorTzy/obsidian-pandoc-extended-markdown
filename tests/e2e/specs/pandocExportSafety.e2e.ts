import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';

import {
    chooseFileType,
    choosePreset,
    choosePresetAction,
    clickInExportDialog,
    getExportDialogState,
    openExportDialog,
    toggleOption,
    typeFileOption,
    typeOutputName,
    waitForExportDialog,
    waitForExportDialogState
} from '../helpers/exportDialogUi';
import {
    answerQuestion,
    closeOpenModals,
    defaultDocxProfile,
    deleteVaultFileIfExists,
    getPersistedProfiles,
    getQuestionText,
    researchHtmlProfile,
    seedPandocExportSettings
} from '../helpers/pandocPresetUi';
import {
    getPresetEditorState,
    openPresetEditor,
    renamePreset,
    selectPreset,
    waitForPresetEditor
} from '../helpers/presetEditorUi';
import type { E2ePandocProfile } from '../helpers/pandocPresetUi';

const editorTitle = 'Export presets';
const exportTitle = 'Export “pandoc-export-safety”';
const notePath = 'pandoc-export-safety.md';
const exportPath = 'pandoc-export-safety (export).md';
const wordPath = 'pandoc-export-safety.docx';
const noteText = '# Pandoc preset workflow\n';

const markdownProfile: E2ePandocProfile = {
    id: 'markdown',
    name: 'Markdown',
    type: 'pandoc',
    to: 'commonmark_x-attributes',
    extension: '.md',
    standalone: true
};

describe('Pandoc export keeps the work of the user', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
    });

    beforeEach(async () => {
        await seedPandocExportSettings([markdownProfile, defaultDocxProfile(), researchHtmlProfile()], '');
    });

    afterEach(async () => {
        await closeOpenModals();
    });

    after(async () => {
        await deleteVaultFileIfExists(notePath);
        await deleteVaultFileIfExists(exportPath);
        await deleteVaultFileIfExists(wordPath);
    });

    it('starts with Word, and exports Markdown next to the note instead of into it', async function () {
        if (!hasPandoc()) this.skip();
        await openExportDialog(notePath);
        expect((await getExportDialogState()).tile).toBe('word');

        await chooseFileType('more', 'Markdown');
        const state = await getExportDialogState();
        expect(`${state.name}${state.extension}`).toBe(exportPath);
        expect(state.command).toContain(`${exportPath}'`);

        await clickInExportDialog('Export');
        await waitForExportDialog(false);
        expect(await readVaultFile(exportPath)).toContain('Pandoc preset workflow');
        expect(await readVaultFile(notePath)).toBe(noteText);
    });

    it('says next to the name and above the footer what is wrong, and does not export', async () => {
        await openExportDialog(notePath);
        await chooseFileType('more', 'Markdown');
        await typeOutputName(notePath);

        const problem = `The export would replace “${notePath}”`;
        await waitForExportDialogState(({ footerProblem }) => footerProblem.includes(problem), problem);
        await clickInExportDialog('Export');
        await waitForExportDialogState(({ strip }) => strip.includes(problem), `the bar to say ${problem}`);
        expect(await readVaultFile(notePath)).toBe(noteText);
    });

    it('asks for a file name while there is none', async () => {
        await openExportDialog(notePath);
        await typeOutputName('');
        expect((await getExportDialogState()).footerProblem).toBe('Type a name for the file.');

        await typeFileOption('output', '');
        await waitForPreviewMessage('• Choose where to save the file.');
        expect((await getExportDialogState()).command).not.toContain(' -o ');
    });

    it('asks in the export dialog before it deletes a preset', async () => {
        await openExportDialog(notePath);
        await chooseFileType('web');
        expect((await getExportDialogState()).preset).toBe('Research HTML');

        await choosePresetAction('Delete');
        expect(await getQuestionText()).toContain('“Research HTML”');
        await browser.keys('Escape');
        await waitForQuestion(false);
        expect(await persistedNames()).toContain('Research HTML');

        await choosePresetAction('Delete');
        await answerQuestion('Delete');
        await browser.waitUntil(async () => !(await persistedNames()).includes('Research HTML'));
        await waitForExportDialog(true);
    });

    it('brings back built-in presets in the preset editor', async () => {
        await openPresetEditor();
        await clickInExportDialog('Bring back built-in presets');

        const { canSave, presets } = await getPresetEditorState();
        expect(presets).toEqual(expect.arrayContaining(['Markdown', 'DOCX', 'Research HTML', 'PDF', 'HTML']));
        expect(canSave).toBe(true);
        expect(await browser.$('button=Bring back built-in presets').isDisplayed()).toBe(false);
    });

    it('asks about unsaved changes however the user closes the editor of the presets', async () => {
        await openPresetEditor();
        await selectPreset('Research HTML');
        await renamePreset('Changed');
        await tryToClose(editorTitle, () => clickInExportDialog('Cancel'), async () => {
            expect((await getPresetEditorState()).name).toBe('Changed');
        });

        await browser.keys('Escape');
        await answerQuestion('Save');
        await waitForPresetEditor(false);
        expect(await persistedNames()).toContain('Changed');

        await openPresetEditor();
        await selectPreset('Changed');
        await renamePreset('Dropped');
        await clickInExportDialog('Cancel');
        await answerQuestion('Discard');
        await waitForPresetEditor(false);
        expect(await persistedNames()).toContain('Changed');
    });

    it('opens the editor from the export dialog, and goes back to the export', async () => {
        await openExportDialog(notePath);
        await chooseFileType('web');
        await toggleOption('Numbered headings');
        await choosePresetAction('Manage presets…');
        await answerQuestion('Keep editing');
        expect(await getQuestionText()).toBeFalsy();
        await choosePresetAction('Manage presets…');
        await answerQuestion('Discard');
        await waitForPresetEditor(true);

        expect((await getPresetEditorState()).selected).toBe('Research HTML');
        await renamePreset('Web notes');
        await clickInExportDialog('Save');
        await waitForPresetEditor(false);
        await browser.$('.pem-export-tile').waitForExist();
        expect(await getExportDialogState()).toMatchObject({ title: exportTitle, tile: 'web', preset: 'Web notes' });
    });

    it('asks about unsaved changes however the user closes the export dialog', async () => {
        const hasNumbers = async () => JSON.stringify(await getPersistedProfiles()).includes('--number-sections');
        const open = async () => {
            await openExportDialog(notePath);
            await chooseFileType('web');
            await choosePreset('Research HTML');
            await toggleOption('Numbered headings');
        };
        await open();
        await tryToClose(exportTitle, () => clickInExportDialog('Cancel'), async () => {
            expect((await getExportDialogState()).command).toContain('--number-sections');
        });

        await clickInExportDialog('Cancel');
        await answerQuestion('Discard');
        await waitForExportDialog(false);
        expect(await hasNumbers()).toBe(false);

        await open();
        await browser.keys('Escape');
        await answerQuestion('Save');
        await waitForExportDialog(false);
        expect(await hasNumbers()).toBe(true);
    });

    it('closes without a question if nothing has changed', async () => {
        await openExportDialog(notePath);
        await chooseFileType('more', 'Markdown');
        await browser.keys('Escape');
        await waitForExportDialog(false);
        expect(await getQuestionText()).toBeFalsy();
    });

    it('offers to save the changes after an export', async function () {
        if (!hasPandoc()) this.skip();
        const wordArguments = async () => (await getPersistedProfiles()).find(({ id }) => id === 'docx')?.extraArgs ?? [];
        await openExportDialog(notePath);
        await toggleOption('Numbered headings');
        await clickInExportDialog('Export');
        await waitForExportDialog(false);
        expect(await wordArguments()).not.toContain('--number-sections');

        await browser.$('.notice').$('button=Save to preset').click();
        await browser.waitUntil(async () => (await wordArguments()).includes('--number-sections'));
    });
});

/** Closes a dialog in all ways, and goes on editing. */
async function tryToClose(title: string, cancel: () => Promise<void>, expectChanges: () => Promise<void>): Promise<void> {
    const ways: Array<[string, () => Promise<void>]> = [
        ['Escape', () => browser.keys('Escape')],
        ['the X', () => clickInDialog(title, '.modal-close-button')],
        ['a click outside', () => clickInDialog(title, '.modal-bg')],
        ['Cancel', cancel]
    ];
    for (const [name, close] of ways) {
        await close();
        await waitForQuestion(true, name);
        expect(await getQuestionText()).toContain('“Research HTML”');
        await answerQuestion('Keep editing');
        await expectChanges();
    }
}

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}

/** Clicks an element which belongs to the dialog, such as the background around it. */
async function clickInDialog(title: string, selector: string): Promise<void> {
    await browser.execute((dialogTitle: string, elementSelector: string) => {
        const heading = Array.from(document.querySelectorAll('.modal-title'))
            .find(element => element.textContent === dialogTitle)!;
        heading.closest('.modal-container')!.querySelector<HTMLElement>(elementSelector)!.click();
    }, title, selector);
}

async function waitForQuestion(isOpen: boolean, afterwards = ''): Promise<void> {
    await browser.waitUntil(async () => Boolean(await getQuestionText()) === isOpen, {
        timeout: 5000,
        timeoutMsg: `Expected the question to be ${isOpen ? 'open' : 'closed'} ${afterwards}`
    });
}

async function waitForPreviewMessage(text: string): Promise<void> {
    await browser.waitUntil(async () => browser.execute((expected: string) =>
        document.querySelector('.pem-pandoc-preview-message')?.textContent?.includes(expected), text), {
        timeout: 5000,
        timeoutMsg: `Expected the preview to say ${text}`
    });
}

async function persistedNames(): Promise<string[]> {
    return (await getPersistedProfiles()).map(({ name }) => name);
}

async function readVaultFile(path: string): Promise<string> {
    return browser.execute((filePath: string) => {
        // @ts-ignore
        return app.vault.adapter.read(filePath);
    }, path);
}
