import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';

import {
    answerQuestion,
    clickCancel,
    clickPresetAction,
    closeOpenModals,
    defaultDocxProfile,
    deleteVaultFileIfExists,
    editOutputFileName,
    getPersistedProfiles,
    getPresetPanelState,
    getQuestionText,
    markNoticesAsOld,
    openCommandPresetPanel,
    openExportPresetPanel,
    renamePreset,
    researchHtmlProfile,
    seedPandocExportSettings,
    selectPreset,
    waitForNewNoticeContaining
} from '../helpers/pandocPresetUi';
import type { E2ePandocProfile } from '../helpers/pandocPresetUi';

const commandTitle = 'Pandoc export command';
const exportTitle = 'Export with pandoc';
const notePath = 'pandoc-export-safety.md';
const exportPath = 'pandoc-export-safety (export).md';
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
    });

    it('starts with Word, and exports Markdown next to the note instead of into it', async function () {
        if (!hasPandoc()) this.skip();
        await openExportPresetPanel(notePath);
        expect((await getPresetPanelState(exportTitle)).selectedPresetName).toBe('DOCX');

        await selectPreset(exportTitle, 'Markdown');
        const state = await getPresetPanelState(exportTitle);
        expect(state.outputFileName).toBe(exportPath);
        expect(state.commandPreview).toContain(`${exportPath}'`);

        await clickExport();
        await waitForModal(exportTitle, false);
        expect(await readVaultFile(exportPath)).toContain('Pandoc preset workflow');
        expect(await readVaultFile(notePath)).toBe(noteText);
    });

    it('says what is wrong in the preview and the notice, and does not export', async () => {
        await openExportPresetPanel(notePath);
        await selectPreset(exportTitle, 'Markdown');
        await editOutputFileName(exportTitle, notePath);

        const problem = `The export would replace “${notePath}”`;
        await waitForPreviewMessage(problem);
        await markNoticesAsOld();
        await clickExport();
        await waitForNewNoticeContaining(problem);
        expect(await readVaultFile(notePath)).toBe(noteText);
    });

    it('asks for a file name while there is none', async () => {
        await openExportPresetPanel(notePath);
        await editOutputFileName(exportTitle, '');

        await waitForPreviewMessage('• Choose where to save the file.');
        expect((await getPresetPanelState(exportTitle)).commandPreview).not.toContain(' -o ');
    });

    it('asks in the export dialog before it deletes a preset', async () => {
        await openExportPresetPanel(notePath);
        await selectPreset(exportTitle, 'Research HTML');

        await clickPresetAction(exportTitle, 'Delete current');
        expect(await getQuestionText()).toContain('“Research HTML”');
        await browser.keys('Escape');
        await waitForQuestion(false);
        expect(await persistedNames()).toContain('Research HTML');

        await clickPresetAction(exportTitle, 'Delete current');
        await answerQuestion('Delete');
        await browser.waitUntil(async () => !(await persistedNames()).includes('Research HTML'));
        expect(await hasModal(exportTitle)).toBe(true);
    });

    it('brings back built-in presets in the preset editor', async () => {
        await openCommandPresetPanel();
        await clickPresetAction(commandTitle, 'Bring back built-in presets');

        const state = await getPresetPanelState(commandTitle);
        expect(state.optionLabels).toEqual(expect.arrayContaining(['Markdown', 'DOCX', 'Research HTML', 'PDF', 'HTML']));
        expect(state.selectedPresetName).toBe('Markdown Hugo');
        expect(state.actionDisabled.bringBackBuiltInPresets).toBe(true);
    });

    for (const { title, open } of [
        { title: exportTitle, open: () => openExportPresetPanel(notePath) },
        { title: commandTitle, open: () => openCommandPresetPanel() }
    ]) {
        it(`asks about unsaved changes however the user closes “${title}”`, async () => {
            await open();
            await selectPreset(title, 'Research HTML');
            await renamePreset(title, 'Changed');

            const ways: Array<[string, () => Promise<void>]> = [
                ['Escape', () => browser.keys('Escape')],
                ['the X', () => clickInDialog(title, '.modal-close-button')],
                ['a click outside', () => clickInDialog(title, '.modal-bg')],
                ['Cancel', () => clickCancel(title)]
            ];
            for (const [name, close] of ways) {
                await close();
                await waitForQuestion(true, name);
                expect(await getQuestionText()).toContain('“Research HTML”');
                await answerQuestion('Keep editing');
                expect((await getPresetPanelState(title)).nameValue).toBe('Changed');
            }

            await browser.keys('Escape');
            await answerQuestion('Save');
            await waitForModal(title, false);
            expect(await persistedNames()).toContain('Changed');

            await open();
            await selectPreset(title, 'Changed');
            await renamePreset(title, 'Dropped');
            await clickCancel(title);
            await answerQuestion('Discard');
            await waitForModal(title, false);
            expect(await persistedNames()).toContain('Changed');
        });
    }

    it('closes without a question if nothing has changed', async () => {
        await openExportPresetPanel(notePath);
        await selectPreset(exportTitle, 'Markdown');
        await browser.keys('Escape');
        await waitForModal(exportTitle, false);
        expect(await getQuestionText()).toBeFalsy();
    });

    it('offers to save the changes after an export', async function () {
        if (!hasPandoc()) this.skip();
        await openExportPresetPanel(notePath);
        await selectPreset(exportTitle, 'Markdown');
        await renamePreset(exportTitle, 'Used once');
        await clickExport();
        await waitForModal(exportTitle, false);
        expect(await persistedNames()).not.toContain('Used once');

        await browser.$('.notice').$('button=Save to preset').click();
        await browser.waitUntil(async () => (await persistedNames()).includes('Used once'));
    });
});

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}

async function clickExport(): Promise<void> {
    await browser.execute(() => {
        Array.from(document.querySelectorAll<HTMLButtonElement>('.pem-pandoc-command-footer button'))
            .find(button => button.textContent === 'Export')!.click();
    });
}

/** Clicks an element which belongs to the dialog, such as the background around it. */
async function clickInDialog(title: string, selector: string): Promise<void> {
    await browser.execute((dialogTitle: string, elementSelector: string) => {
        const heading = Array.from(document.querySelectorAll('.modal-title'))
            .find(element => element.textContent === dialogTitle)!;
        heading.closest('.modal-container')!.querySelector<HTMLElement>(elementSelector)!.click();
    }, title, selector);
}

async function hasModal(title: string): Promise<boolean> {
    return browser.execute((dialogTitle: string) =>
        Array.from(document.querySelectorAll('.modal-title')).some(({ textContent }) => textContent === dialogTitle),
    title);
}

async function waitForModal(title: string, isOpen: boolean): Promise<void> {
    await browser.waitUntil(async () => await hasModal(title) === isOpen, {
        timeout: 10000,
        timeoutMsg: `Expected “${title}” to be ${isOpen ? 'open' : 'closed'}`
    });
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
