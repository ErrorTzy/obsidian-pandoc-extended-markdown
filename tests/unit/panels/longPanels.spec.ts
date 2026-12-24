import { App, Component, MarkdownRenderer, MarkdownView, Plugin } from 'obsidian';

import { StructuredPanelCollection } from '../../../src/views/panels/StructuredPanelCollection';
import { DefinitionListPanelModule } from '../../../src/views/panels/modules/DefinitionListPanelModule';
import { ExampleListPanelModule } from '../../../src/views/panels/modules/ExampleListPanelModule';
import type { PanelItemSpec } from '../../../src/views/panels/modules/PanelTypes';

jest.mock('obsidian');

const flush = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 0));

/** Show a note in a panel, and return the Markdown which each update renders. */
function openPanel(Module: typeof ExampleListPanelModule | typeof DefinitionListPanelModule, note: string) {
    const components: Component[] = [];
    let rendered: string[] = [];
    jest.spyOn(MarkdownRenderer, 'render').mockImplementation((_app, markdown, element, _path, component) => {
        rendered.push(markdown);
        components.push(component);
        element.textContent = markdown;
        return Promise.resolve();
    });

    const plugin = new Plugin(new App(), {} as never) as Plugin & { settings: object };
    plugin.settings = {};
    const view = new MarkdownView(null as never);
    const setCursor = jest.fn();
    let content = note;
    view.file = { path: 'note.md' } as never;
    view.editor = { getValue: () => content, setCursor, scrollIntoView: jest.fn() } as never;
    const container = document.createElement('div');
    container.empty = () => container.replaceChildren();

    const panel = new Module(plugin as never);
    panel.onActivate(container, view);
    const takeRendered = (): string[] => {
        const result = rendered;
        rendered = [];
        return result;
    };
    return {
        panel, container, view, setCursor, components, takeRendered,
        update: (text: string) => {
            content = text;
            panel.onUpdate(view);
            return takeRendered();
        },
        getItems: () => Array.from(container.querySelectorAll('li'))
    };
}

describe('panels of long notes', () => {
    beforeEach(() => {
        Object.defineProperty(global, 'ResizeObserver', { configurable: true, value: undefined });
    });

    afterEach(() => jest.restoreAllMocks());

    it('renders nothing again until the note changes', () => {
        const { getItems, takeRendered, update } = openPanel(ExampleListPanelModule, '(@a) one\n(@b) two');
        expect(takeRendered()).toEqual(['one', 'two']);
        const items = getItems();

        expect(update('(@a) one\n(@b) two')).toEqual([]);
        expect(update('text\n\n(@a) one\n(@b) two')).toEqual([]);
        expect(getItems()).toEqual(items);
    });

    it('only renders the content of items which an edit changes', () => {
        const { container, getItems, setCursor, takeRendered, update } =
            openPanel(ExampleListPanelModule, '(@a) one\n(@b) see (@c)\n(@c) three');
        expect(takeRendered()).toEqual(['one', 'see (3)', 'three']);
        const [first, , third] = getItems();

        // All numbers change, and with them the reference.
        expect(update('(@new) zero\n(@a) one\n(@b) see (@c)\n(@c) three')).toEqual(['zero', 'see (4)']);
        expect(getItems()).toHaveLength(4);
        expect([getItems()[1], getItems()[3]]).toEqual([first, third]);
        expect(Array.from(container.querySelectorAll('.pem-example-list-view-number'),
            ({ textContent }) => textContent)).toEqual(['1', '2', '3', '4']);

        // Kept items go to their new position in the note.
        first.querySelector<HTMLElement>('.pem-example-list-view-content')?.click();
        expect(setCursor).toHaveBeenLastCalledWith({ line: 1, ch: 0 });

        expect(update('(@c) three\n(@a) one')).toEqual([]);
        expect(getItems()).toEqual([third, first]);
    });

    it('keeps the terms of other items with the same definition', () => {
        const { getItems, takeRendered, update } =
            openPanel(DefinitionListPanelModule, 'A\n: same\n\nB\n: same\n\nC\n: same\n');
        expect(takeRendered().sort()).toEqual(['A', 'B', 'C', 'same', 'same', 'same']);
        const [first, , third] = getItems();

        expect(update('A\n: same\n\nC\n: same\n')).toEqual([]);
        expect(getItems()).toEqual([first, third]);
        expect(update('A\n: same\n\nD\n: same\n')).toEqual(['D']);
        expect(getItems()).toEqual([first, third]);
    });

    it('unloads the content of removed items', () => {
        const { components, panel, update } = openPanel(ExampleListPanelModule, '(@a) one\n(@b) two');
        const unload = components.map(component => jest.spyOn(component, 'unload'));

        update('(@b) two');
        expect(unload.map(({ mock }) => mock.calls.length)).toEqual([1, 0]);
        panel.onDeactivate();
        expect(unload.map(({ mock }) => mock.calls.length)).toEqual([1, 1]);
    });

    it('renders many items in steps, and stops once they are outdated', async () => {
        // Each reading of the clock is one step later.
        let now = 0;
        jest.spyOn(performance, 'now').mockImplementation(() => now += 1000);
        const examples = Array.from({ length: 150 }, (_, index) => `(@) item ${index}`);
        const { getItems, takeRendered, update } = openPanel(ExampleListPanelModule, examples.join('\n'));
        expect(takeRendered()).toHaveLength(100);

        await flush();
        expect(takeRendered()).toHaveLength(20);
        expect(update('(@) other')).toEqual(['other']);
        await flush();
        expect(takeRendered()).toEqual([]);
        expect(getItems()).toHaveLength(1);

        update(examples.join('\n'));
        for (let step = 0; step < 5; step++) {
            await flush();
        }
        expect(getItems().map(item => item.querySelector('.pem-example-list-view-content')?.textContent))
            .toEqual(examples.map((_, index) => `item ${index}`));
    });
});

describe('overflow of long panels', () => {
    it('lays out all items at once to measure them', async () => {
        let measure = (): void => undefined;
        Object.defineProperty(global, 'ResizeObserver', {
            configurable: true,
            value: class {
                constructor(callback: () => void) {
                    measure = callback;
                }
                observe = jest.fn();
                disconnect = jest.fn();
            }
        });
        const items = Array.from({ length: 50 }, (_, index): PanelItemSpec => ({
            key: `${index}`,
            identityParts: [],
            renderContent: element => {
                Object.defineProperty(element, 'scrollHeight', { get: () => (log.push('read'), 80) });
                const { toggle } = element.classList;
                element.classList.toggle = (name, force) => {
                    log.push('write');
                    return toggle.call(element.classList, name, force);
                };
            }
        }));
        const log: string[] = [];
        const expandedKeys = new Set(items.map(({ key }) => key));
        new StructuredPanelCollection(
            document.createElement('div'), { title: '', items, expandedKeys }, new AbortController().signal).render();
        await flush();

        log.length = 0;
        measure();
        const layouts = log.filter((entry, index) => entry === 'read' && log[index - 1] === 'write');
        expect(log.filter(entry => entry === 'read')).toHaveLength(50);
        expect(layouts).toHaveLength(1);
    });
});
