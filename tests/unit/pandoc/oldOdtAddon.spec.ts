import { describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import { removeOldOdtAddon } from '../../../src/pandoc/gui/obsidian/workspace/oldOdtAddon';
import { createApp, createDependencies, createSystem } from './guiFixture';

const ADDON_FOLDER = '/vault/.obsidian/pandoc-preview-addons';
const INSTALLED = {
    enabled: true,
    status: 'installed',
    version: '0.5.9',
    checksum: 'abc',
    // Not used: the folder is always the one in the folder of the settings of this vault.
    installPath: '/other/place/webodf-0.5.9'
};

describe('the WebODF add-on of older versions', () => {
    describe('in stored settings', () => {
        it.each([
            ['which was installed', INSTALLED],
            ['whose installation failed', { enabled: false, status: 'failed', installPath: '/x', lastError: 'No network.' }]
        ])('is replaced with a note to remove its files, if it is one %s', (_name, odtAddon) => {
            const settings = normalizeStored({ debounceMs: 900, odtAddon });

            expect(settings.preview).toEqual({ debounceMs: 900, removeOdtAddonFiles: true });
            expect(JSON.stringify(settings)).not.toContain('odtAddon');
        });

        it.each([
            ['was never installed', { enabled: false, status: 'not-installed' }],
            ['is not known', undefined],
            ['is not readable', 'installed']
        ])('is dropped if it %s', (_name, odtAddon) => {
            const settings = normalizeStored({ debounceMs: 900, odtAddon });

            expect(Object.keys(settings.preview)).toEqual(['debounceMs']);
        });

        it('keeps the note until the files are removed', () => {
            const once = normalizeStored({ odtAddon: INSTALLED });

            expect(normalizePandocExportSettings(JSON.parse(JSON.stringify(once))).preview.removeOdtAddonFiles).toBe(true);
        });
    });

    describe('on the disk', () => {
        it('is removed once, and the settings are saved without the note', async () => {
            const { plugin, remove } = createPlugin({ odtAddon: INSTALLED });

            await Promise.all([removeOldOdtAddon(plugin, { remove }), removeOldOdtAddon(plugin, { remove })]);
            await removeOldOdtAddon(plugin, { remove });

            expect(remove.mock.calls).toEqual([[ADDON_FOLDER]]);
            expect(plugin.settings.pandocExport.preview).toEqual({ debounceMs: 700 });
            expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
        });

        it('is left alone if no add-on was installed', async () => {
            const { plugin, remove } = createPlugin({});

            await removeOldOdtAddon(plugin, { remove });

            expect(remove).not.toHaveBeenCalled();
            expect(plugin.saveSettings).not.toHaveBeenCalled();
        });

        it('is removed at the next time if it cannot be removed now', async () => {
            const { plugin, remove } = createPlugin({ odtAddon: INSTALLED });
            remove.mockRejectedValueOnce(new Error('EBUSY'));

            await removeOldOdtAddon(plugin, { remove });

            expect(plugin.settings.pandocExport.preview.removeOdtAddonFiles).toBe(true);
            expect(plugin.saveSettings).not.toHaveBeenCalled();

            await removeOldOdtAddon(plugin, { remove });

            expect(remove).toHaveBeenCalledTimes(2);
            expect(plugin.settings.pandocExport.preview.removeOdtAddonFiles).toBeUndefined();
        });

        it('is not looked for without the folder of the vault', async () => {
            const { plugin, remove } = createPlugin({ odtAddon: INSTALLED });
            (plugin.app as { vault: { adapter: unknown } }).vault.adapter = {};

            await removeOldOdtAddon(plugin, { remove });

            expect(remove).not.toHaveBeenCalled();
        });

        it('is removed when the export is used, not when the settings are loaded', async () => {
            const { plugin, remove } = createPlugin({ odtAddon: INSTALLED });
            expect(remove).not.toHaveBeenCalled();

            new PandocExportManager(plugin, createDependencies({ system: createSystem({ remove }) }));
            await new Promise(resolve => setTimeout(resolve, 0));

            expect(remove.mock.calls).toEqual([[ADDON_FOLDER]]);
        });
    });
});

function normalizeStored(preview: unknown) {
    return normalizePandocExportSettings({ preview } as never);
}

function createPlugin(preview: unknown) {
    return {
        plugin: {
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: normalizeStored(preview) },
            saveSettings: jest.fn(async () => undefined)
        },
        remove: jest.fn(async (_path: string) => undefined)
    };
}
