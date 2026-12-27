import { openSettingTab } from './settingTabHarness';

describe('panel order settings', () => {
    const LIST = 'list-panel';
    const PANELS = ['custom-labels', 'example-lists', 'definition-lists', 'fenced-divs', 'footnotes'] as const;
    // Its panel is hidden, but keeps its place in the order.
    const HIDDEN = { enableDefinitionLists: false };

    it('only shows the panels of enabled syntax', () => {
        expect(openSettingTab().getOrder(LIST)).toEqual(PANELS);
        expect(openSettingTab(HIDDEN).getOrder(LIST))
            .toEqual(['custom-labels', 'example-lists', 'fenced-divs', 'footnotes']);
    });

    it.each([
        ['fenced-divs', 'Move up', ['custom-labels', 'fenced-divs', 'example-lists', 'definition-lists', 'footnotes']],
        ['example-lists', 'Move down', ['custom-labels', 'definition-lists', 'fenced-divs', 'example-lists', 'footnotes']],
        ['footnotes', 'Move to top', ['footnotes', 'custom-labels', 'example-lists', 'definition-lists', 'fenced-divs']],
        ['custom-labels', 'Move to bottom', ['example-lists', 'definition-lists', 'fenced-divs', 'footnotes', 'custom-labels']],
        ['custom-labels', 'Move up', PANELS],
        ['footnotes', 'Move down', PANELS]
    ])('moves %s past the next shown panel with %s', async (id, button, expected) => {
        const { getOrder, move, plugin } = openSettingTab(HIDDEN);
        await move(LIST, id, button);
        expect(plugin.settings.panelOrder).toEqual(expected);
        expect(getOrder(LIST)).toEqual(expected.filter(panel => panel !== 'definition-lists'));
    });

    it('restores the default order', async () => {
        const { move, plugin } = openSettingTab({ panelOrder: [...PANELS].reverse() });
        await move(LIST, 'footnotes', 'Restore to Default');
        expect(plugin.settings.panelOrder).toEqual(PANELS);
    });
});
