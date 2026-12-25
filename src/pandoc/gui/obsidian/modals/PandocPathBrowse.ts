import { createButton } from './controls';
import { refreshTemplateDisplay } from './PandocTemplateValueInput';
import type { OptionValueKind } from '../../../core';

type BrowseKind = 'file' | 'folder';

export interface PandocPathBrowser {
    chooseFile(defaultPath?: string): Promise<string | undefined>;
    chooseFolder(defaultPath?: string): Promise<string | undefined>;
}

export function browseKindForValue(valueKind: OptionValueKind | undefined): BrowseKind | undefined {
    if (valueKind === 'file') return 'file';
    if (valueKind === 'directory' || valueKind === 'pathList') return 'folder';
    return undefined;
}

/** Adds a button which asks for a path and puts it into `input`, a template value field. */
export function addBrowseButton(
    container: HTMLElement,
    kind: BrowseKind,
    input: HTMLInputElement,
    onChoose: (path: string) => void,
    browser: PandocPathBrowser | undefined
): void {
    createButton(container, 'Browse', () => {
        void choosePath(kind, input.value, browser).then(path => {
            if (!path) return;
            input.value = path;
            onChoose(path);
            refreshTemplateDisplay(input);
        });
    });
}

async function choosePath(
    kind: BrowseKind,
    defaultPath: string,
    browser: PandocPathBrowser | undefined
): Promise<string | undefined> {
    return kind === 'file' ? browser?.chooseFile(defaultPath) : browser?.chooseFolder(defaultPath);
}
