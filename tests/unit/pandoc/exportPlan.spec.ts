import { describe, expect, it } from '@jest/globals';

import {
    createCustomShellDisabledResult,
    DEFAULT_EXPORT_PROFILES,
    normalizePandocExportSettings,
    resolveDefaultOutputFolder,
    selectExportProfile
} from '../../../src/pandoc/core';

describe('pandoc export planning core', () => {
    it('selects the last used profile, else the first one', () => {
        const settings = normalizePandocExportSettings({
            lastExportProfileId: 'docx'
        });

        expect(selectExportProfile(settings)?.id).toBe('docx');
        expect(selectExportProfile({
            ...settings,
            lastExportProfileId: 'missing'
        })?.id).toBe(DEFAULT_EXPORT_PROFILES[0].id);
    });

    it('resolves the default output folder', () => {
        const settings = normalizePandocExportSettings({
            defaultOutputFolderMode: 'last',
            lastOutputFolder: '/last'
        });

        expect(resolveDefaultOutputFolder({
            settings,
            currentFilePath: '/vault/folder/note.md',
            vaultDir: '/vault',
            fullCurrentPath: '/vault/folder/note.md'
        })).toBe('/last');
    });

    it.each([
        ['custom' as const, { customOutputFolder: 'exports' }],
        ['last' as const, { lastOutputFolder: 'exports' }]
    ])('resolves a relative %s folder against the vault', (mode, folder) => {
        const settings = normalizePandocExportSettings({ defaultOutputFolderMode: mode, ...folder });

        expect(resolveDefaultOutputFolder({
            settings,
            currentFilePath: 'folder/note.md',
            vaultDir: '/vault',
            fullCurrentPath: '/vault/folder/note.md'
        })).toBe('/vault/exports');
    });

    it('models disabled custom shell profiles as failed process results', () => {
        expect(createCustomShellDisabledResult('echo ${outputPath}')).toMatchObject({
            executable: 'echo ${outputPath}',
            ok: false,
            error: 'Custom shell profile is not explicitly enabled.'
        });
    });
});
