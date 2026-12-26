import { setIcon } from 'obsidian';

import { browsePath } from './PandocPathBrowse';
import { showVariables } from './PandocTemplateValueInput';
import type { BrowseKind, PathBrowser } from './PandocPathBrowse';

export interface FieldToolsConfig {
    /** What the value can be chosen as, if it is a path. */
    browse?: BrowseKind;
    browser: PathBrowser;
    onChoose: (value: string) => void;
}

/** Adds small buttons inside of a template value field, which show while the field is used or pointed at. */
export function addFieldTools(input: HTMLInputElement, { browse, browser, onChoose }: FieldToolsConfig): void {
    const frame = input.parentElement!;
    frame.classList.add('has-tools');
    frame.classList.toggle('has-browse-tool', browse !== undefined);
    const tools = frame.createDiv({ cls: 'pem-pandoc-field-tools' });
    // The field keeps the focus, and the place where a variable goes.
    tools.onmousedown = event => event.preventDefault();
    if (browse) {
        const label = browse === 'file' ? 'Choose a file' : 'Choose a folder';
        const button = tools.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } });
        setIcon(button, 'folder-open');
        button.onclick = () => browsePath(browse, input, onChoose, browser);
    }
    tools.createEl('button', { cls: 'clickable-icon', text: '$', attr: { 'aria-label': 'Insert a variable' } })
        .onclick = () => showVariables(input);
}
