import { App, Component, MarkdownRenderer, MarkdownView } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';
import type { PandocExtendedMarkdownPlugin } from '../../../src/core/main';
import type { BasePanelModule } from '../../../src/views/panels/modules/BasePanelModule';

import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { createPlugin } from '../../helpers/obsidianFakes';

export type PanelClass = new (plugin: PandocExtendedMarkdownPlugin, title: string) => BasePanelModule;

/** Show a note in a panel, which renders Markdown as plain text and tells what it has rendered. */
export function openPanel(
    Module: PanelClass,
    note: string,
    settings: Partial<PandocExtendedMarkdownSettings> = {}
) {
    const components: Component[] = [];
    let rendered: string[] = [];
    jest.spyOn(MarkdownRenderer, 'render').mockImplementation((_app, markdown, element, _path, component) => {
        rendered.push(markdown);
        components.push(component);
        element.textContent = markdown;
        return Promise.resolve();
    });
    const takeRendered = (): string[] => {
        const result = rendered;
        rendered = [];
        return result;
    };

    let content = note;
    const setCursor = jest.fn();
    const editor = { getValue: () => content, setCursor, scrollIntoView: jest.fn() };
    const view = Object.assign(new MarkdownView(null as never), { file: { path: 'note.md' }, editor }) as never;
    const plugin = Object.assign(createPlugin(new App()), { settings: normalizeSettings(settings) });
    const container = document.createElement('div');
    container.empty = () => container.replaceChildren();

    const panel = new Module(plugin as never, 'Panel');
    panel.onActivate(container, view);
    return {
        panel, container, editor, view, setCursor, components, takeRendered,
        update: (text: string): string[] => {
            content = text;
            panel.onUpdate(view);
            return takeRendered();
        },
        getItems: () => Array.from(container.querySelectorAll('li')),
        click: (selector: string) => container.querySelector<HTMLElement>(selector)?.click()
    };
}
