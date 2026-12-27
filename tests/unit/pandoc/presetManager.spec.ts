import { describe, expect, it } from '@jest/globals';

import { PandocPresetManager } from '../../../src/pandoc/core/presetManager';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import type { ExportProfile, PandocExportProfile } from '../../../src/pandoc/core/export/types';
import { BUNDLED_CATALOG } from './catalogFixture';

describe('Pandoc preset manager', () => {
    it('creates new presets with unique user-facing names and hidden ids', () => {
        const manager = new PandocPresetManager([
            profile('new-preset', 'New preset')
        ], BUNDLED_CATALOG);

        const draft = manager.addPreset('html');

        expect(draft.name).toBe('New preset 2');
        expect(draft.id).toBe('new-preset-2');
    });

    it('starts a new preset with what its type of file needs', () => {
        const manager = new PandocPresetManager([profile('html', 'HTML')], BUNDLED_CATALOG);
        manager.addPreset('pdf-slides');

        const { id, name, ...added } = manager.saveAll(BUNDLED_CATALOG)[1];
        expect([id, name]).toEqual(['new-preset', 'New preset']);
        const source = new PandocPresetManager(DEFAULT_EXPORT_PROFILES.filter(item => item.id === 'pdf-slides'), BUNDLED_CATALOG);
        source.copySelected('Copy');
        expect(added).toEqual({ ...source.saveAll(BUNDLED_CATALOG)[1], id: undefined, name: undefined });
    });

    it('takes back a deletion which is not saved, with the changes of the preset', () => {
        const manager = new PandocPresetManager([profile('a', 'A'), profile('b', 'B')], BUNDLED_CATALOG);
        manager.select('b');
        manager.selectedDraft().extension = '.htm';
        manager.deleteSelected();
        expect(manager.deletedDrafts().map(({ id }) => id)).toEqual(['b']);
        manager.selectedDraft().name = 'B';

        manager.undelete('b');
        expect(manager.selectedDraft()).toMatchObject({ id: 'b', name: 'B 2', extension: '.htm' });
        expect(manager.deletedDrafts()).toEqual([]);
        expect(manager.isUnsaved('b')).toBe(true);
    });

    it('saves only the selected preset when saving current', () => {
        const manager = new PandocPresetManager([
            profile('html', 'HTML'),
            profile('docx', 'DOCX')
        ], BUNDLED_CATALOG);
        manager.visibleDrafts()[0].name = 'Unsaved HTML';
        manager.select('docx');
        manager.selectedDraft().name = 'Saved DOCX';

        const profiles = manager.saveSelected(BUNDLED_CATALOG);

        expect(profiles.find(item => item.id === 'html')?.name).toBe('HTML');
        expect(profiles.find(item => item.id === 'docx')?.name).toBe('Saved DOCX');
    });

    it('keeps pending deletions out of save current but includes them in save all', () => {
        const manager = new PandocPresetManager([
            profile('html', 'HTML'),
            profile('docx', 'DOCX')
        ], BUNDLED_CATALOG);

        manager.select('html');
        expect(manager.deleteSelected()).toBe(true);
        expect(manager.saveSelected(BUNDLED_CATALOG).map(item => item.id))
            .toEqual(['html', 'docx']);
        expect(manager.saveAll(BUNDLED_CATALOG).map(item => item.id))
            .toEqual(['docx']);
    });

    it('saves a deletion without the unsaved changes of other presets', () => {
        const manager = new PandocPresetManager([
            profile('html', 'HTML'),
            profile('docx', 'DOCX'),
            profile('pdf', 'PDF')
        ], BUNDLED_CATALOG);
        manager.visibleDrafts()[0].name = '';
        manager.addPreset('html');
        manager.select('docx');
        manager.deleteSelected();

        expect(manager.saveDeletions().map(item => item.name)).toEqual(['HTML', 'PDF']);
        expect(manager.visibleDrafts()[0].name).toBe('');
        manager.select('html');
        expect(manager.canResetSelected()).toBe(true);
    });

    it('does not bring back a saved deletion with a later save', () => {
        const manager = new PandocPresetManager([
            profile('html', 'HTML'),
            profile('docx', 'DOCX')
        ], BUNDLED_CATALOG);
        manager.select('docx');
        manager.deleteSelected();
        manager.saveDeletions();

        expect(manager.saveSelected(BUNDLED_CATALOG).map(item => item.id)).toEqual(['html']);
    });

    it('resets a saved preset to the last saved snapshot', () => {
        const manager = new PandocPresetManager([
            profile('html', 'HTML')
        ], BUNDLED_CATALOG);
        manager.selectedDraft().name = 'Edited HTML';

        expect(manager.canResetSelected()).toBe(true);
        manager.resetSelected();
        expect(manager.selectedDraft().name).toBe('HTML');
    });

    it('restores a selected built-in preset to the shipped default', () => {
        const defaultHtml = DEFAULT_EXPORT_PROFILES.find(item => item.id === 'html');
        expect(defaultHtml?.type).toBe('pandoc');
        if (defaultHtml?.type !== 'pandoc') return;

        const manager = new PandocPresetManager([
            { ...defaultHtml, extraArgs: ['--toc'] }
        ], BUNDLED_CATALOG);

        expect(manager.canRestoreSelected()).toBe(true);
        manager.restoreSelected();
        expect(manager.saveAll(BUNDLED_CATALOG)[0]).toMatchObject({
            id: 'html',
            name: 'HTML',
            extraArgs: defaultHtml.extraArgs
        });
    });

    it('knows whether a built-in preset is saved as it came, whatever its name is', () => {
        const manager = new PandocPresetManager(DEFAULT_EXPORT_PROFILES, BUNDLED_CATALOG);
        manager.select('docx');
        manager.selectedDraft().name = 'Word';
        manager.selectedDraft().optionRows.push({ key: '--toc', value: '' });
        expect(manager.selectedIsOriginal()).toBe(true);

        manager.saveSelected(BUNDLED_CATALOG);
        expect(manager.selectedIsOriginal()).toBe(false);

        manager.addPreset('html');
        expect(manager.selectedIsOriginal()).toBe(false);
    });

    it('knows which presets have unsaved changes', () => {
        const manager = new PandocPresetManager([profile('a', 'A'), profile('b', 'B'), profile('c', 'C')], BUNDLED_CATALOG);
        expect(manager.unsavedNames()).toEqual([]);

        manager.selectedDraft().name = 'Renamed';
        manager.select('b');
        manager.deleteSelected();
        manager.addPreset('html');
        expect(manager.unsavedNames()).toEqual(['A', 'B', 'New preset']);

        manager.saveAll(BUNDLED_CATALOG);
        expect(manager.unsavedNames()).toEqual([]);
    });

    it('only checks presets with unsaved changes before it saves them', () => {
        const manager = new PandocPresetManager([
            { ...profile('old', 'Old'), extraArgs: ['--columns=wide'] } as ExportProfile,
            profile('html', 'HTML')
        ], BUNDLED_CATALOG);
        manager.select('html');
        manager.selectedDraft().optionRows.push({ key: '--columns', value: '' });

        expect(manager.validateUnsaved(BUNDLED_CATALOG, []).filter(({ severity }) => severity === 'error'))
            .toEqual([expect.objectContaining({
                message: 'HTML: Enter a value for --columns, or remove this option.'
            })]);
    });

    it('saves unsaved changes into settings which have changed since', () => {
        const manager = new PandocPresetManager([profile('a', 'A'), profile('b', 'B')], BUNDLED_CATALOG);
        manager.selectedDraft().name = 'New A';

        expect(manager.saveUnsavedInto([profile('b', 'New B'), profile('a', 'A')], BUNDLED_CATALOG)
            .map(({ name }) => name)).toEqual(['New B', 'New A']);
    });

    it('copies a preset with its changes, which the original keeps or loses', () => {
        const manager = new PandocPresetManager([profile('html', 'HTML')], BUNDLED_CATALOG);
        manager.selectedDraft().optionRows.push({ key: '--toc', value: '' });

        manager.copySelected('HTML');
        expect(manager.selectedDraft()).toMatchObject({ id: 'html-2', name: 'HTML 2' });
        expect(manager.unsavedNames()).toEqual(['HTML', 'HTML 2']);

        manager.select('html');
        manager.moveChangesToCopy('论文');
        const profiles = manager.saveSelected(BUNDLED_CATALOG);
        expect(profiles.map(({ id, name }) => [id, name])).toEqual([['html', 'HTML'], ['preset', '论文']]);
        // The first one is not written anew, and has no extra arguments as before.
        expect(profiles.map(item => item.type === 'pandoc' && item.extraArgs)).toEqual([undefined, ['--toc']]);
        expect(manager.unsavedNames()).toEqual(['HTML 2']);
    });

    it('renames a preset without saving its other changes', () => {
        const manager = new PandocPresetManager([profile('html', 'HTML')], BUNDLED_CATALOG);
        manager.selectedDraft().optionRows.push({ key: '--toc', value: '' });

        manager.renameSelected(' Mine ');

        // The stored preset is not written anew, so it has no `--toc` and no fields which it did not have.
        expect(manager.savedProfiles()).toEqual([profile('html', 'Mine')]);
        expect(manager.unsavedNames()).toEqual(['Mine']);
    });

    it('only saves a deleted built-in preset which was changed', () => {
        const manager = new PandocPresetManager([profile('mine', 'DOCX')], BUNDLED_CATALOG);
        manager.borrowBuiltIn('docx');
        expect(manager.selectedDraft()).toMatchObject({ id: 'docx', name: 'DOCX 2' });
        expect(manager.unsavedNames()).toEqual([]);
        expect(manager.saveAll(BUNDLED_CATALOG).map(({ id }) => id)).toEqual(['mine']);

        manager.borrowBuiltIn('docx');
        manager.selectedDraft().optionRows.push({ key: '--toc', value: '' });
        expect(manager.unsavedNames()).toEqual(['DOCX 2']);
        expect(manager.saveSelected(BUNDLED_CATALOG).map(({ id }) => id)).toEqual(['mine', 'docx']);
    });

    it('keeps a name which differs from the old one only by its case', () => {
        const manager = new PandocPresetManager([profile('a', 'Lab report'), profile('b', 'Other')], BUNDLED_CATALOG);

        manager.renameSelected('Lab Report');
        expect(manager.selectedDraft().name).toBe('Lab Report');

        manager.renameSelected('other');
        expect(manager.selectedDraft().name).toBe('other 2');
    });

    describe('presets which the user has not changed', () => {
        const mine: ExportProfile = {
            ...profile('mine', 'Mine'),
            extraArgs: ['--citeproc', 'metadata.yaml', '-Vlang=de', '--css', 'a.css', '--pdf-engine-opt', '-shell-escape']
        };
        const open = () => {
            const manager = new PandocPresetManager([profile('html', 'HTML'), mine], BUNDLED_CATALOG);
            manager.selectedDraft().optionRows.push({ key: '--toc', value: '' });
            return manager;
        };

        it('stay as they are stored when another one is saved', () => {
            const manager = open();

            expect(manager.isUnsaved('mine')).toBe(false);
            expect(manager.saveSelected(BUNDLED_CATALOG)[1]).toBe(mine);
            expect(manager.savedProfiles()[1]).toBe(mine);
        });

        it('stay as they are stored when another one is deleted', () => {
            const manager = open();
            manager.deleteSelected();

            expect(manager.saveDeletions()).toEqual([mine]);
        });

        it('stay as they are stored when all are saved', () => {
            const manager = open();

            expect(manager.saveAll(BUNDLED_CATALOG)[1]).toBe(mine);
            expect(manager.saveUnsavedInto([mine], BUNDLED_CATALOG)).toEqual([mine]);
        });

        it('are stored with their new name', () => {
            const manager = open();
            manager.select('mine');
            manager.renameSelected('Thesis');

            expect(manager.savedProfiles()[1]).toEqual({ ...mine, name: 'Thesis' });
        });
    });

    describe('missing built-in presets', () => {
        const builtInIds = DEFAULT_EXPORT_PROFILES.map(({ id }) => id);

        it('can be brought back, without changes of the others', () => {
            const manager = new PandocPresetManager([profile('mine', 'docx'), { ...profile('html', 'My HTML') }], BUNDLED_CATALOG);
            expect(manager.canAddBuiltIns()).toBe(true);

            const names = manager.addBuiltIns();
            const profiles = manager.saveAll(BUNDLED_CATALOG);

            expect(names).toHaveLength(DEFAULT_EXPORT_PROFILES.length - 1);
            expect(manager.canAddBuiltIns()).toBe(false);
            expect(profiles.map(({ id }) => id).sort()).toEqual([...builtInIds, 'mine'].sort());
            expect(profiles.find(({ id }) => id === 'html')?.name).toBe('My HTML');
            // Two presets must not have one name.
            expect(profiles.find(({ id }) => id === 'docx')?.name).toBe('DOCX 2');
        });

        it('can be brought back before their deletion is saved', () => {
            const manager = new PandocPresetManager(DEFAULT_EXPORT_PROFILES, BUNDLED_CATALOG);
            manager.select('pdf');
            manager.deleteSelected();

            expect(manager.addBuiltIns()).toEqual(['PDF']);
            expect(manager.selectedDraft().id).toBe('pdf');
            expect(manager.unsavedNames()).toEqual([]);
        });
    });
});

function profile(id: string, name: string): PandocExportProfile {
    return {
        id,
        name,
        type: 'pandoc',
        to: 'html',
        extension: '.html'
    };
}
