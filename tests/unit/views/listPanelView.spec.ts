import { App, MarkdownRenderer, MarkdownView, WorkspaceLeaf } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';

import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { ListPanelView } from '../../../src/views/panels/ListPanelView';
import { createPlugin } from '../../helpers/obsidianFakes';

jest.mock('obsidian');

const NOTE = '{::P} label\n\n(@a) example\n\nterm\n: definition';

async function openView(settings: Partial<PandocExtendedMarkdownSettings> = {}, note: string | null = NOTE) {
    const render = jest.spyOn(MarkdownRenderer, 'render').mockImplementation((_app, markdown, element) => {
        element.textContent = markdown;
        return Promise.resolve();
    });
    const app = new App();
    const handlers = new Map<string, () => void>();
    app.workspace.on = jest.fn((name: string, handler: () => void) => handlers.set(name, handler)) as never;
    let text = note ?? '';
    const markdownView = Object.assign(new MarkdownView(null as never),
        { file: { path: 'note.md' }, editor: { getValue: () => text } });
    const getActiveView = jest.fn().mockReturnValue(note === null ? null : markdownView);
    app.workspace.getActiveViewOfType = getActiveView;

    const plugin = Object.assign(createPlugin(app), {
        settings: normalizeSettings(settings),
        registerHoverLinkSource: jest.fn()
    });
    const leaf = Object.assign(new WorkspaceLeaf(), { detach: jest.fn() });
    const view = Object.assign(new ListPanelView(leaf, plugin as never), { app, leaf });
    document.body.replaceChildren(view.contentEl);
    await view.onOpen();

    const getTabs = (): HTMLElement[] => Array.from(view.contentEl.querySelectorAll<HTMLElement>('[role="tab"]'));
    return {
        getActiveView, getTabs, handlers, leaf, plugin, view,
        getTab: (label: string) => getTabs().find(tab => tab.textContent === label) as HTMLElement,
        getSelected: () => getTabs().filter(tab => tab.getAttribute('aria-selected') === 'true')
            .map(({ textContent }) => textContent),
        getContent: () => view.contentEl.querySelector('[role="tabpanel"]')?.textContent ?? '',
        setText: (newText: string) => { text = newText; },
        takeRendered: () => {
            const rendered = render.mock.calls.map(([, markdown]) => markdown);
            render.mockClear();
            return rendered;
        }
    };
}

describe('ListPanelView', () => {
    afterEach(() => jest.restoreAllMocks());

    it('has a tab for each panel, in the order of the settings', async () => {
        const { getSelected, getTabs, takeRendered } = await openView();
        expect(getTabs().map(({ textContent }) => textContent)).toEqual(['{::}', '(@)', 'DL:', ':::', '[^]']);
        expect(getTabs().map(tab => tab.getAttribute('aria-label')))
            .toEqual(['Custom Labels', 'Example Lists', 'Definition Lists', 'Fenced Divs', 'Footnotes']);
        expect(getSelected()).toEqual(['{::}']);
        expect(takeRendered()).toEqual(['label']);

        const reordered = await openView({ panelOrder: ['footnotes', 'example-lists'] });
        expect(reordered.getTabs().map(({ textContent }) => textContent))
            .toEqual(['[^]', '(@)', '{::}', 'DL:', ':::']);
    });

    it('has no tabs for syntax which is turned off', async () => {
        const { getSelected, getTabs } = await openView({
            enableCustomLabelLists: false,
            enableDefinitionLists: false,
            enableExampleLists: false,
            enableFencedDivs: false
        });
        expect(getTabs().map(({ textContent }) => textContent)).toEqual(['[^]']);
        expect(getSelected()).toEqual(['[^]']);
    });

    it('shows another panel after a click or a key', async () => {
        const { getContent, getSelected, getTab } = await openView();
        getTab('(@)').click();
        expect(getSelected()).toEqual(['(@)']);
        expect(getContent()).toContain('example');
        expect(getContent()).not.toContain('label');

        const press = (key: string): boolean => (document.activeElement ?? document.body)
            .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        getTab('(@)').focus();
        press('ArrowRight');
        expect(getSelected()).toEqual(['DL:']);
        expect(document.activeElement).toBe(getTab('DL:'));
        press('End');
        press('ArrowRight');
        expect(getSelected()).toEqual(['{::}']);
        press('ArrowLeft');
        expect(getSelected()).toEqual(['[^]']);
        press('Home');
        expect(getSelected()).toEqual(['{::}']);
    });

    it('keeps the shown panel when the settings change, and only renders that one', async () => {
        const { getSelected, getTab, plugin, takeRendered, view } = await openView();
        getTab('(@)').click();
        takeRendered();

        plugin.settings.enableDefinitionLists = false;
        view.refreshPanels();
        expect(getSelected()).toEqual(['(@)']);
        expect(getTab('DL:')).toBeUndefined();
        expect(takeRendered()).toEqual(['example']);

        plugin.settings.enableExampleLists = false;
        view.refreshPanels();
        expect(getSelected()).toEqual(['{::}']);
    });

    it.each(['active-leaf-change', 'editor-change', 'file-open', 'layout-change'])(
        'updates the panel a moment after %s', async name => {
            const { getContent, handlers, setText } = await openView();
            jest.useFakeTimers();
            setText('{::P} changed');
            handlers.get(name)?.();
            expect(getContent()).not.toContain('changed');
            await jest.advanceTimersByTimeAsync(300);
            expect(getContent()).toContain('changed');
            jest.useRealTimers();
        });

    it('keeps the last note while another kind of view is active', async () => {
        const { getActiveView, getContent, view } = await openView();
        getActiveView.mockReturnValue(null);
        view.refreshPanels();
        expect(getContent()).toContain('label');
    });

    it('says that there is no note', async () => {
        expect((await openView({}, null)).getContent()).toBe('No active file');
    });

    it('closes itself if it is turned off', async () => {
        const { getTabs, leaf } = await openView({ enableListPanel: false });
        expect(leaf.detach).toHaveBeenCalled();
        expect(getTabs()).toEqual([]);
    });

    it('is empty once it is closed', async () => {
        const { view } = await openView();
        await view.onClose();
        expect(view.contentEl.childElementCount).toBe(0);
    });
});
