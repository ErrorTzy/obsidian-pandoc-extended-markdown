import { createButton } from './controls';
import { refreshTemplateDisplay } from './PandocTemplateValueInput';
import type { OptionValueKind, PandocDesktopPort } from '../../../core';

export type BrowseKind = 'file' | 'folder';

export type PathBrowser = Pick<PandocDesktopPort, 'chooseFile' | 'chooseFolder'>;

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
    browser: PathBrowser
): void {
    createButton(container, 'Browse', () => browsePath(kind, input, onChoose, browser));
}

export function browsePath(
    kind: BrowseKind,
    input: HTMLInputElement,
    onChoose: (path: string) => void,
    browser: PathBrowser
): void {
    const chosen = kind === 'file' ? browser.chooseFile(input.value) : browser.chooseFolder(input.value);
    void chosen.then(path => {
        if (!path) return;
        input.value = path;
        onChoose(path);
        refreshTemplateDisplay(input);
    });
}
