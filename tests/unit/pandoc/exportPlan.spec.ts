import { describe, expect, it } from '@jest/globals';

import { resolveDefaultOutputFolder } from '../../../src/pandoc/core/export/exportPlan';
import { selectExportProfile } from '../../../src/pandoc/core/export/profileChoice';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';

describe('pandoc export planning core', () => {
    it('selects the last used profile, else Word, else the first one', () => {
        const settings = normalizePandocExportSettings({
            lastExportProfileId: 'docx'
        });

        expect(selectExportProfile(settings)?.id).toBe('docx');
        expect(selectExportProfile({
            ...settings,
            lastExportProfileId: 'missing'
        })?.id).toBe('docx');
        expect(selectExportProfile(normalizePandocExportSettings())?.id).toBe('docx');
        expect(selectExportProfile({
            ...normalizePandocExportSettings(),
            profiles: DEFAULT_EXPORT_PROFILES.filter(({ id }) => id !== 'docx')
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
});
