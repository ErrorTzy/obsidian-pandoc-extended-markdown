import { describe, expect, it } from '@jest/globals';

import { PandocPresetManager } from '../../../src/pandoc/core/presetManager';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { describeUnreadProfiles, normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import type { PandocExportSettings } from '../../../src/pandoc/core/export/types';
import { BUNDLED_CATALOG } from './catalogFixture';

const DOCX = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'docx')!;
const CURRENT_VERSION = normalizePandocExportSettings().presetsVersion;

/** Presets of this version, so that none are added. */
function stored(profiles: unknown[]): Partial<PandocExportSettings> {
    return { profiles, presetsVersion: CURRENT_VERSION } as Partial<PandocExportSettings>;
}

/** Loads what `data.json` has, and returns what the next save writes. */
function loadAndSave(pandocExport: unknown): PandocExportSettings & Record<string, unknown> {
    const loaded = normalizeSettings({ pandocExport } as never);
    return JSON.parse(JSON.stringify(normalizeSettings(loaded).pandocExport)) as PandocExportSettings & Record<string, unknown>;
}

describe('settings of a newer version of the plugin', () => {
    const stored = { presetsVersion: CURRENT_VERSION + 3, profiles: [DOCX], futureSetting: { a: 1 }, preview: { debounceMs: 900 } };

    it('keep their version, so that the newer version does not add presets again which the user has deleted', () => {
        expect(loadAndSave(stored)).toMatchObject({ presetsVersion: CURRENT_VERSION + 3, profiles: [DOCX] });
    });

    it('keep what this version does not know', () => {
        expect(loadAndSave(stored).futureSetting).toEqual({ a: 1 });
        expect(loadAndSave({ profiles: [{ ...DOCX, futureField: true }] }).profiles[0]).toMatchObject({ futureField: true });
    });

    it('lose the switches which older versions had, as they are read only once', () => {
        const saved = loadAndSave({ profiles: [DOCX], openOutputFile: false, revealOutputFile: true });

        expect(saved).toMatchObject({ afterExport: 'folder' });
        expect(saved).not.toHaveProperty('openOutputFile');
        expect(saved).not.toHaveProperty('revealOutputFile');
    });

    it('get the version of this one if they are older or have none', () => {
        expect(loadAndSave({ profiles: [DOCX], presetsVersion: 1 }).presetsVersion).toBe(CURRENT_VERSION);
        expect(loadAndSave({ profiles: [DOCX], presetsVersion: 'x' }).presetsVersion).toBe(CURRENT_VERSION);
        expect(loadAndSave(undefined).presetsVersion).toBe(CURRENT_VERSION);
    });
});

describe('presets which were written by hand', () => {
    const custom = { id: 'mine', name: 'My command', type: 'custom', extension: '.pdf', commandTemplate: 'my-script' };

    it.each([
        ['no extension', { ...custom, extension: undefined }, 'extension'],
        ['no command', { ...custom, commandTemplate: undefined, command: 'my-script' }, 'commandTemplate'],
        ['an unknown type', { ...custom, type: 'shell' }, 'type'],
        ['no output format', { ...DOCX, id: 'mine', name: 'My command', to: undefined }, 'to'],
        ['one argument instead of a list', { ...DOCX, id: 'mine', name: 'My command', luaFilters: 'x.lua' }, 'luaFilters'],
        ['a number as an argument', { ...DOCX, id: 'mine', name: 'My command', extraArgs: ['--toc-depth', 2] }, 'extraArgs'],
        ['a number as a property', { ...DOCX, id: 'mine', name: 'My command', metadata: { year: 2026 } }, 'metadata'],
        ['numbers as names', { ...custom, name: 5 }, 'name']
    ])('are kept apart with %s, and stay in the file', (_name, wrong, field) => {
        const loaded = normalizePandocExportSettings(stored([DOCX, wrong]));
        const saved = loadAndSave(stored([DOCX, wrong]));

        expect(loaded.profiles).toEqual([DOCX]);
        expect(saved.unreadProfiles).toEqual([JSON.parse(JSON.stringify(wrong))]);
        expect(describeUnreadProfiles(loaded)).toEqual([expect.stringContaining(field)]);
        // What the dialogs do with all presets.
        expect(() => new PandocPresetManager(loaded.profiles, BUNDLED_CATALOG).validateUnsaved(BUNDLED_CATALOG, [])).not.toThrow();
    });

    it('are read again once they are right', () => {
        const saved = loadAndSave(stored([DOCX, { ...custom, extension: undefined }]));
        const repaired = { ...saved, unreadProfiles: [custom] };

        expect(loadAndSave(repaired).profiles).toEqual([DOCX, custom]);
        expect(loadAndSave(repaired)).not.toHaveProperty('unreadProfiles');
        expect(describeUnreadProfiles(normalizePandocExportSettings(repaired))).toEqual([]);
    });

    it('are named in the message, as far as they have a name', () => {
        const loaded = normalizePandocExportSettings(stored([DOCX, { ...custom, extension: '' }, 5, null]));

        expect(describeUnreadProfiles(loaded)).toEqual([
            '“My command”: “extension” is missing.',
            '5 is not a preset.',
            'null is not a preset.'
        ]);
    });

    it('both stay if a copied one has the id of its original', () => {
        const copy = { ...DOCX, name: 'My Word', extraArgs: ['--toc'] };

        expect(loadAndSave(stored([DOCX, copy])).profiles).toEqual([DOCX, { ...copy, id: 'my-word' }]);
    });

    it('are not replaced by the built-in ones if none of them can be read', () => {
        const saved = loadAndSave({ profiles: [{ ...custom, type: 'shell' }] });

        expect(saved.unreadProfiles).toHaveLength(1);
        expect(saved.profiles.map(({ id }) => id)).toEqual(DEFAULT_EXPORT_PROFILES.map(({ id }) => id));
    });
});

describe('settings with values of a wrong type', () => {
    const defaults = normalizePandocExportSettings();

    it.each([
        [{ profiles: {} }], [{ profiles: 'x' }], [{ profiles: [null, 5, 'a'] }], ['x'], [null], [[]], [5],
        [{ env: 'abc' }], [{ env: null }], [{ preview: 'x' }], [{ preview: { debounceMs: '900', odtAddon: 'x' } }],
        [{ citations: 5 }], [{ lastProfileIds: ['a'] }], [{ pdfFonts: [] }], [{ unreadProfiles: 'x' }]
    ])('load %j without an error', stored => {
        expect(() => loadAndSave(stored)).not.toThrow();
        expect(loadAndSave(stored).profiles.length).toBeGreaterThan(0);
    });

    it('use the standard instead', () => {
        const loaded = normalizePandocExportSettings({
            enabled: 'no', pandocPath: 5, customOutputFolder: 5, env: { A: 1, B: null, C: 'c' }, lastOutputFolder: 5,
            lastExportProfileId: {}, showOverwriteConfirmation: 'yes', suggestRuntimeEnvVariables: 1
        } as never);

        expect(loaded).toMatchObject({
            enabled: defaults.enabled, pandocPath: '', customOutputFolder: '', env: { C: 'c' },
            showOverwriteConfirmation: defaults.showOverwriteConfirmation,
            suggestRuntimeEnvVariables: defaults.suggestRuntimeEnvVariables
        });
        expect(loaded.lastOutputFolder).toBeUndefined();
        expect(loaded.lastExportProfileId).toBeUndefined();
    });
});
