import { browser, expect } from '@wdio/globals';

import {
    addPreset,
    choosePreset,
    choosePresetAction,
    chooseFileType,
    getExportDialogState,
    getFileOption,
    getPresetActions,
    openExportDialog,
    showAllOptions,
    showSimpleOptions,
    submitPresetName,
    toggleOption,
    typeFileOption,
    typeInExportDialog,
    waitForExportDialogState
} from '../helpers/exportDialogUi';
import {
    answerQuestion,
    closeOpenModals,
    defaultHtmlProfile,
    deleteVaultFileIfExists,
    getHarnessPersistedProfiles,
    getPersistedProfiles,
    getSavedDataProfiles,
    installSettingsSaveHarness,
    markNoticesAsOld,
    researchHtmlProfile,
    resolveSettingsSavesInOrder,
    restoreSettingsSaveHarness,
    seedPandocExportSettings,
    seedProfiles,
    waitForNewNoticeContaining,
    waitForNoticeContaining
} from '../helpers/pandocPresetUi';
import {
    getPresetEditorState,
    openPresetEditor,
    renamePreset,
    savePresets,
    selectPreset,
    waitForPresetEditor
} from '../helpers/presetEditorUi';
import type { E2ePandocProfile } from '../helpers/pandocPresetUi';

const RESTORE = 'Restore built-in version';
const notePath = 'pandoc-preset-workflows.md';
const testVault = './tests/e2e/vaults/test-vault';

describe('Pandoc preset workflows', () => {
    before(async () => {
        await browser.reloadObsidian({
            vault: testVault
        });
    });

    afterEach(async () => {
        await restoreSettingsSaveHarness();
        await closeOpenModals();
    });

    after(async () => {
        await deleteVaultFileIfExists(notePath);
    });

    it('renders baseline preset state in both panels', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');

        await openPresetEditor();
        const editor = await getPresetEditorState();
        expect(editor).toMatchObject({
            presets: ['DOCX', 'HTML', 'Research HTML'], selected: 'HTML', name: 'HTML', status: '', canSave: false
        });
        expect(editor.command).toContain('--toc');
        expect(editor.command).toContain('/modified/html/assets');
        expect(await getPresetActions()).toMatchObject({ [RESTORE]: true, 'Undo changes': false, Delete: true });
        await selectPreset('DOCX');
        expect((await getPresetActions())[RESTORE]).toBe(false);
        await selectPreset('Research HTML');
        expect(await getPresetActions()).not.toHaveProperty(RESTORE);

        await openExportDialog(notePath);
        const state = await getExportDialogState();
        expect(state).toMatchObject({
            tile: 'web', presets: ['HTML', 'Research HTML'], preset: 'HTML',
            name: 'pandoc-preset-workflows', extension: '.html'
        });
        expect(state.command).toContain('--toc');
        expect(state.command).toContain('/modified/html/assets');
        expect((await getPresetActions())[RESTORE]).toBe(true);
        await choosePreset('Research HTML');
        expect(await getPresetActions()).not.toHaveProperty(RESTORE);
        // There is nothing to say about an unchanged built-in preset which is the only one.
        await chooseFileType('word');
        expect((await getExportDialogState()).presets).toEqual([]);
    });

    it('creates, renames, saves, and deletes new presets from both panels', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openPresetEditor();
        await addPreset('Web page');
        await addPreset('Word');
        let editor = await getPresetEditorState();
        expect(editor.presets).toEqual(['DOCX', 'New preset 2', 'HTML', 'Research HTML', 'New preset']);
        expect(editor.selected).toBe('New preset 2');
        expect(editor.command).toContain('-t docx');
        await renamePreset('  Lab Report  ');
        await selectPreset('New preset');
        await choosePresetAction('Delete');
        editor = await getPresetEditorState();
        // It has never been saved, so that there is nothing to undo.
        expect([editor.presets, editor.deleted]).toEqual([['DOCX', 'Lab Report', 'HTML', 'Research HTML'], []]);
        expect(await getPersistedProfiles()).toEqual(seedProfiles());
        await savePresets();
        await waitForPresetEditor(false);
        const added = await getPersistedProfiles();
        expect(added.slice(0, -1).map(({ id, name }) => [id, name])).toEqual(seedProfiles().map(({ id, name }) => [id, name]));
        expect(added[added.length - 1]).toMatchObject({ id: 'new-preset-2', name: 'Lab Report', to: 'docx', extension: '.docx' });

        await seedPandocExportSettings(seedProfiles(), 'html');
        await openExportDialog(notePath);
        await toggleOption('Numbered headings');
        await choosePresetAction('Save as new preset…');
        await submitPresetName('  Field Report  ');
        await waitForNoticeContaining('Saved the preset “Field Report”.');
        expect(await getExportDialogState()).toMatchObject({
            presets: ['HTML', 'Research HTML', 'Field Report'], preset: 'Field Report'
        });
        const profiles = await getPersistedProfiles();
        expect(profileNamed(profiles, 'Field Report')?.extraArgs).toContain('--number-sections');
        expect(profileById(profiles, 'html')?.extraArgs).not.toContain('--number-sections');
        expect(new Set(profiles.map(profile => profile.id)).size).toBe(profiles.length);

        await choosePresetAction('Duplicate');
        await waitForExportDialogState(({ preset }) => preset === 'Field Report copy', 'the copy to be selected');
        await choosePresetAction('Delete');
        await answerQuestion('Delete');
        await browser.waitUntil(async () => (await getPersistedProfiles()).length === profiles.length);
        expect(await getPersistedProfiles()).toEqual(profiles);
    });

    it('saves all changes of the editor at once, for both dialogs', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openPresetEditor();
        await renamePreset('Session HTML');
        await selectPreset('Research HTML');
        await renamePreset('Published Research');
        expect(await getPresetEditorState()).toMatchObject({
            unsaved: ['Session HTML', 'Published Research'], status: '2 presets not saved', canSave: true
        });
        expect(await getPersistedProfiles()).toEqual(seedProfiles());
        await savePresets();
        await waitForPresetEditor(false);

        const names = (await getSavedDataProfiles()).map(({ id, name }) => [id, name]);
        expect(names).toEqual([['html', 'Session HTML'], ['docx', 'DOCX'], ['research-html', 'Published Research']]);
        await openPresetEditor();
        expect((await getPresetEditorState()).presets).toEqual(['DOCX', 'Session HTML', 'Published Research']);
        await openExportDialog(notePath);
        expect((await getExportDialogState()).presets).toEqual(['Session HTML', 'Published Research']);
    });

    it('resets current edits to the last saved snapshot without mutating settings', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openPresetEditor();
        await renamePreset('Edited HTML');
        await showAllOptions('images');
        await typeInExportDialog('Image folders', '/tmp/pandoc-reset-assets');
        await typeFileOption('to', 'docx');
        let editor = await getPresetEditorState();
        expect(editor.command).toContain('-t docx');
        expect(editor.command).toContain('/tmp/pandoc-reset-assets');
        await choosePresetAction('Undo changes');
        editor = await getPresetEditorState();
        expect(editor).toMatchObject({ name: 'HTML', status: '', canSave: false });
        expect(editor.command).toContain('-t html');
        expect(editor.command).toContain('/modified/html/assets');
        expect(editor.command).not.toContain('/tmp/pandoc-reset-assets');
        expect(await getPersistedProfiles()).toEqual(seedProfiles());

        await seedPandocExportSettings(seedProfiles(), 'html');
        await openExportDialog(notePath);
        const originalProfiles = await getPersistedProfiles();
        await showAllOptions('images');
        await typeInExportDialog('Image folders', '/tmp/pandoc-reset-assets');
        await typeFileOption('to', 'docx');
        let state = await getExportDialogState();
        expect(state).toMatchObject({ tile: 'word', extension: '.docx' });
        expect(state.command).toContain('-t docx');
        expect(state.command).toContain('/tmp/pandoc-reset-assets');
        expect(await getPersistedProfiles()).toEqual(originalProfiles);

        await choosePresetAction('Undo changes');
        state = await getExportDialogState();
        expect(state).toMatchObject({ tile: 'web', preset: 'HTML', extension: '.html' });
        expect(state.command).toContain('-t html');
        expect(state.command).toContain('/modified/html/assets');
        expect(state.command).not.toContain('/tmp/pandoc-reset-assets');
        expect(await getPersistedProfiles()).toEqual(originalProfiles);
    });

    it('restores modified built-in presets to shipped defaults and leaves user presets unrestorable', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openPresetEditor();
        await choosePresetAction(RESTORE);
        const editor = await getPresetEditorState();
        expect(editor.command).not.toContain('--toc');
        expect(editor.command).toContain('--embed-resources');
        expect((await getPresetActions())[RESTORE]).toBe(false);
        await savePresets();
        await waitForPresetEditor(false);
        let profiles = await getPersistedProfiles();
        expectRestoredHtmlProfile(profileById(profiles, 'html'));

        await seedPandocExportSettings(seedProfiles(), 'html');
        await openExportDialog(notePath);
        await choosePresetAction(RESTORE);
        const restored = await getExportDialogState();
        expect(restored).toMatchObject({ name: 'pandoc-preset-workflows', extension: '.html' });
        expect(restored.command).not.toContain('--toc');
        await choosePresetAction('Save changes');
        await waitForNoticeContaining('Saved the preset “HTML”.');
        profiles = await getPersistedProfiles();
        expectRestoredHtmlProfile(profileById(profiles, 'html'));
    });

    it('deletes presets with the other changes in the editor, and at once in the export dialog', async () => {
        await seedPandocExportSettings(seedProfiles(), 'docx');
        await openPresetEditor();
        await choosePresetAction('Delete');
        expect(await getPresetEditorState()).toMatchObject({
            presets: ['HTML', 'Research HTML'], deleted: ['DOCX'], selected: 'HTML', status: '1 preset will be deleted'
        });
        expect(profileById(await getPersistedProfiles(), 'docx')).toBeDefined();
        await browser.$('.pem-preset-row.is-deleted button').click();
        expect(await getPresetEditorState()).toMatchObject({ selected: 'DOCX', deleted: [], canSave: false });

        await choosePresetAction('Delete');
        await savePresets();
        await waitForPresetEditor(false);
        expect(profileById(await getPersistedProfiles(), 'docx')).toBeUndefined();

        await seedPandocExportSettings(seedProfiles(), 'docx');
        const secondDocx = { ...researchHtmlProfile(), id: 'letter', name: 'Letter', to: 'docx', extension: '.docx' };
        await seedPandocExportSettings([...seedProfiles(), secondDocx], 'docx');
        await openExportDialog(notePath);
        expect((await getExportDialogState()).presets).toEqual(['DOCX', 'Letter']);
        await choosePresetAction('Delete');
        await answerQuestion('Delete');
        await browser.waitUntil(async () =>
            !Boolean(profileById(await getPersistedProfiles(), 'docx')), {
            timeout: 5000,
            timeoutMsg: 'Expected export modal deletion to persist immediately'
        });
        expect(await getExportDialogState()).toMatchObject({ tile: 'word', presets: ['Letter'], preset: 'Letter' });

        const singleProfile = [researchHtmlProfile()];
        await seedPandocExportSettings(singleProfile, 'research-html');
        await openPresetEditor();
        expect((await getPresetActions()).Delete).toBe(false);

        await openExportDialog(notePath);
        expect((await getPresetActions()).Delete).toBe(false);
        expect(await getPersistedProfiles()).toEqual(singleProfile);
    });

    it('survives multi-operation and cross-panel preset chains', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openPresetEditor();
        await addPreset('Web page');
        await renamePreset('Cross Panel HTML');
        await selectPreset('HTML');
        await choosePresetAction(RESTORE);
        await selectPreset('DOCX');
        await choosePresetAction('Delete');
        await savePresets();
        await waitForPresetEditor(false);

        const profiles = await getPersistedProfiles();
        expect(profileNamed(profiles, 'Cross Panel HTML')).toBeDefined();
        expect(profileById(profiles, 'docx')).toBeUndefined();
        expect(profileById(profiles, 'html')?.extraArgs).not.toContain('--toc');

        await openExportDialog(notePath);
        expect((await getExportDialogState()).presets).toEqual(['HTML', 'Research HTML', 'Cross Panel HTML']);
        await choosePreset('Cross Panel HTML');
        await choosePresetAction('Delete');
        await answerQuestion('Delete');

        await browser.waitUntil(async () =>
            profileNamed(await getPersistedProfiles(), 'Cross Panel HTML') === undefined);
        await openPresetEditor();
        expect((await getPresetEditorState()).presets).toEqual(['HTML', 'Research HTML']);
    });

    it('updates the name and the extension of the file with the preset', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openExportDialog(notePath);
        const target = async () => {
            const { command, extension, name } = await getExportDialogState();
            expect(command).toContain(`/${name}${extension}`);
            return `${name}${extension}`;
        };
        expect(await target()).toBe('pandoc-preset-workflows.html');
        await chooseFileType('word');
        expect(await target()).toBe('pandoc-preset-workflows.docx');
        await chooseFileType('web');
        await choosePreset('Research HTML');
        expect(await target()).toBe('pandoc-preset-workflows-research.html');

        await typeFileOption('to', 'docx');
        expect(await target()).toBe('pandoc-preset-workflows-research.docx');
        expect(await getFileOption('output')).toBe('pandoc-preset-workflows-research.docx');
        await choosePresetAction('Undo changes');
        expect(await target()).toBe('pandoc-preset-workflows-research.html');
        await showSimpleOptions();
        await choosePreset('HTML');
        await choosePresetAction(RESTORE);
        expect(await target()).toBe('pandoc-preset-workflows.html');
    });

    it('blocks blank, duplicate, and invalid selected preset saves without mutating settings', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openPresetEditor();
        const expectBlocked = async (problem: string) => {
            await markNoticesAsOld();
            await savePresets();
            await waitForNewNoticeContaining('Before the preset can be saved:');
            await waitForPresetEditor(true);
            expect((await getPresetEditorState()).problems.join()).toContain(problem);
            expect(await getPersistedProfiles()).toEqual(seedProfiles());
        };
        await renamePreset('   ');
        await expectBlocked('Give the preset a name.');
        await renamePreset('HTML');
        await selectPreset('Research HTML');
        await renamePreset(' html ');
        await expectBlocked('Another preset is already called “html”.');
        await renamePreset('Research HTML');
        await typeFileOption('to', '');
        await expectBlocked('Choose an output format.');

        await seedPandocExportSettings(seedProfiles(), 'research-html');
        await openExportDialog(notePath);
        const originalProfiles = await getPersistedProfiles();
        await choosePresetAction('Rename…');
        await submitPresetName('   ');
        expect(await browser.$('.pem-export-presets input').isExisting()).toBe(true);
        expect(await getPersistedProfiles()).toEqual(originalProfiles);
        await browser.keys('Escape');
        expect(await getExportDialogState()).toMatchObject({ preset: 'Research HTML' });

        await typeFileOption('to', '');
        await markNoticesAsOld();
        await choosePresetAction('Save changes');
        await waitForNewNoticeContaining('Before the preset can be saved:');
        expect((await getExportDialogState()).problems).toEqual(['Choose an output format.']);
        expect(await getPersistedProfiles()).toEqual(originalProfiles);
    });

    it('keeps the last of several quick changes while they are saved', async () => {
        await seedPandocExportSettings(seedProfiles(), 'html');
        await openExportDialog(notePath);
        await installSettingsSaveHarness();
        await toggleOption('Numbered headings');
        await choosePresetAction('Save changes');
        await toggleOption('Table of contents');
        await choosePresetAction('Save changes');
        await resolveSettingsSavesInOrder();

        const saved = profileById(await getHarnessPersistedProfiles(), 'html');
        expect(saved?.extraArgs).toContain('--number-sections');
        expect(saved?.extraArgs).not.toContain('--toc');
    });
});

function profileById(profiles: E2ePandocProfile[], id: string): E2ePandocProfile | undefined {
    return profiles.find(profile => profile.id === id);
}

function profileNamed(profiles: E2ePandocProfile[], name: string): E2ePandocProfile | undefined {
    return profiles.find(profile => profile.name === name);
}

function expectRestoredHtmlProfile(profile: E2ePandocProfile | undefined): void {
    const expected = defaultHtmlProfile();
    expect(profile?.id).toBe(expected.id);
    expect(profile?.name).toBe(expected.name);
    expect(profile?.to).toBe(expected.to);
    expect(profile?.extension).toBe(expected.extension);
    expect(profile?.standalone).toBe(expected.standalone);
    expect(profile?.resourcePaths).toEqual(expected.resourcePaths);
    expect(profile?.luaFilters).toEqual(expected.luaFilters);
    expect(profile?.extraArgs).toEqual(expected.extraArgs);
    expect(profile?.extraArgs).not.toContain('--toc');
}
