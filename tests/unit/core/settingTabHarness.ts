import { App } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';

import { PandocExtendedMarkdownSettingTab } from '../../../src/core/settings';
import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';

/** Show the settings tab, and find its controls by their texts. */
export function openSettingTab(settings: Partial<PandocExtendedMarkdownSettings> = {}) {
    const app = new App();
    const plugin = {
        app,
        settings: normalizeSettings(settings),
        saveSettings: jest.fn().mockResolvedValue(undefined),
        updateListPanelAvailability: jest.fn(),
        refreshListPanels: jest.fn(),
        getPandocDependencies: createPandocDependencies
    };
    const tab = new PandocExtendedMarkdownSettingTab(app, plugin as never);
    tab.display();
    const { containerEl } = tab;
    return {
        app, containerEl, plugin, tab,
        /** Change the toggle of the setting with this name, and wait until it is saved. */
        toggle: async (name: string, value: boolean): Promise<void> => {
            const item = Array.from(containerEl.querySelectorAll<HTMLElement>('.setting-item'))
                .find(element => element.querySelector('.setting-item-name')?.textContent === name);
            const input = item?.querySelector<HTMLInputElement>('input[type="checkbox"]');
            if (!input) {
                throw new Error(`There is no toggle for ${name}`);
            }
            input.checked = value;
            input.dispatchEvent(new Event('change'));
            await flush();
        },
        /** Select an item of a list whose order can be changed, and click one of its buttons. */
        move: async (list: string, id: string, buttonText: string): Promise<void> => {
            const container = containerEl.querySelector(`.pem-${list}-order-container`);
            container?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.click();
            Array.from(containerEl.querySelectorAll<HTMLButtonElement>(`.pem-${list}-order-container button`))
                .find(button => button.textContent === buttonText)?.click();
            await flush();
        },
        getOrder: (list: string): (string | undefined)[] => Array.from(
            containerEl.querySelectorAll<HTMLElement>(`.pem-${list}-order-list [data-id]`), ({ dataset }) => dataset.id)
    };
}

function flush(): Promise<void> {
    return new Promise(resolve => window.setTimeout(resolve, 0));
}
