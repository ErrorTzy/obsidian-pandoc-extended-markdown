import type { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';

import { openSettingTab } from './settingTabHarness';

type Toggle = [name: string, key: keyof PandocExtendedMarkdownSettings];

const SYNTAX_TOGGLES: Toggle[] = [
    ['Hash auto-number lists', 'enableHashAutoNumber'],
    ['Pandoc list lenient spacing', 'enableListsWithoutPrecedingBlankline'],
    ['Readable fenced div shorthand', 'enableReadableFencedDivSyntax'],
    ['Fenced div titles and references', 'enableFencedDivExtras'],
    ['Custom label lists', 'enableCustomLabelLists']
];
const OTHER_TOGGLES: Toggle[] = [
    ['Auto-renumber lists', 'autoRenumberLists'],
    ['Cycle ordered list markers', 'enableOrderedListMarkerCycling'],
    ['List panel', 'enableListPanel']
];

describe('toggles in the settings tab', () => {
    function openWithNote() {
        const rerender = jest.fn();
        const result = openSettingTab();
        result.app.workspace.getLeavesOfType = jest.fn(type =>
            type === 'markdown' ? [{ view: { previewMode: { rerender } } }] : []) as never;
        return { ...result, rerender };
    }

    it('has a toggle for each switch', () => {
        const { containerEl, plugin } = openSettingTab();
        const getSwitches = (): unknown[] =>
            Object.values(plugin.settings).filter(value => typeof value === 'boolean');
        expect(getSwitches()).not.toContain(false);

        containerEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(input => {
            input.checked = false;
            input.dispatchEvent(new Event('change'));
        });
        expect(getSwitches()).not.toContain(true);
    });

    it.each(SYNTAX_TOGGLES)('renders open notes again after a change of %s', async (name, key) => {
        const { app, plugin, rerender, toggle } = openWithNote();
        const value = !plugin.settings[key];
        await toggle(name, value);

        expect(plugin.settings[key]).toBe(value);
        expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
        expect(app.workspace.updateOptions).toHaveBeenCalled();
        expect(rerender).toHaveBeenCalledWith(true);
        expect(plugin.refreshListPanels).toHaveBeenCalled();
    });

    it.each(OTHER_TOGGLES)('does not render notes again after a change of %s', async (name, key) => {
        const { plugin, rerender, toggle } = openWithNote();
        const value = !plugin.settings[key];
        await toggle(name, value);

        expect(plugin.settings[key]).toBe(value);
        expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
        expect(rerender).not.toHaveBeenCalled();
    });
});
