import { App } from 'obsidian';

import { PandocExtendedMarkdownPlugin } from '../../../src/core/main';
import { PandocExtendedMarkdownSettingTab } from '../../../src/core/settings';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../../src/shared/types/settingsTypes';

describe('settings save queue', () => {
    it('saves the latest settings again after a save request arrives while saving', async () => {
        const plugin = new PandocExtendedMarkdownPlugin(undefined as never, undefined as never);
        const pendingSaves: Array<{
            snapshot: typeof DEFAULT_SETTINGS;
            resolve: () => void;
        }> = [];
        plugin.settings = {
            ...DEFAULT_SETTINGS,
            enableFencedDivs: false
        };
        plugin.saveData = jest.fn((data: unknown) => new Promise<void>(resolve => {
            pendingSaves.push({
                snapshot: JSON.parse(JSON.stringify(data)),
                resolve
            });
        }));

        const firstSave = plugin.saveSettings();
        plugin.settings.enableFencedDivs = true;
        const secondSave = plugin.saveSettings();

        expect(pendingSaves).toHaveLength(1);
        expect(pendingSaves[0].snapshot.enableFencedDivs).toBe(false);

        pendingSaves[0].resolve();
        await Promise.resolve();

        expect(pendingSaves).toHaveLength(2);
        expect(pendingSaves[1].snapshot.enableFencedDivs).toBe(true);

        pendingSaves[1].resolve();
        await Promise.all([firstSave, secondSave]);
        expect(plugin.saveData).toHaveBeenCalledTimes(2);
    });

    it('keeps the settings object, which controls of the settings tab hold', async () => {
        const plugin = new PandocExtendedMarkdownPlugin(new App(), undefined as never);
        const saved: Array<typeof DEFAULT_SETTINGS> = [];
        plugin.saveData = jest.fn((data: unknown) => {
            saved.push(data as typeof DEFAULT_SETTINGS);
            return Promise.resolve();
        });
        plugin.settings = normalizeSettings({});
        const { settings } = plugin;
        const { orderedListMarkerOrder: [first, second, third, ...rest] } = normalizeSettings({});
        const tab = new PandocExtendedMarkdownSettingTab(plugin.app, plugin);
        tab.display();
        tab.containerEl.querySelector<HTMLElement>(`[data-id="${first}"]`)?.click();
        const moveDown = Array.from(tab.containerEl.querySelectorAll<HTMLElement>(
            '.pem-ordered-list-order-container button')).find(button => button.textContent === 'Move down');

        moveDown?.click();
        await new Promise(resolve => window.setTimeout(resolve, 0));
        moveDown?.click();
        await new Promise(resolve => window.setTimeout(resolve, 0));

        expect(plugin.settings).toBe(settings);
        expect(saved).toHaveLength(2);
        expect(saved[1].orderedListMarkerOrder).toEqual([second, third, first, ...rest]);
    });

    it('only writes settings which it knows', async () => {
        const plugin = new PandocExtendedMarkdownPlugin(new App(), undefined as never);
        plugin.saveData = jest.fn(() => Promise.resolve());
        plugin.settings = { ...normalizeSettings({}), unknown: true } as typeof DEFAULT_SETTINGS;

        await plugin.saveSettings();

        expect(plugin.saveData).toHaveBeenCalledWith(normalizeSettings({}));
    });
});
