import { browser } from '@wdio/globals';

import { clickInExportDialog } from './exportDialogUi';
import { closeOpenModals } from './pandocPresetUi';

const EDITOR = '.pem-preset-editor';

/** What the editor of the presets shows. The helpers for the options of the export dialog also work here. */
export interface PresetEditorState {
    presets: string[];
    deleted: string[];
    /** The names in the list with a mark. */
    unsaved: string[];
    selected: string;
    name: string;
    command: string;
    problems: string[];
    status: string;
    canSave: boolean;
}

export async function openPresetEditor(): Promise<void> {
    await closeOpenModals();
    await browser.execute(() => {
        // @ts-ignore
        app.setting.open();
        // @ts-ignore
        app.setting.openTabById('pandoc-extended-markdown');
    });
    await browser.$('button=Manage presets').waitForExist({ timeout: 10_000 });
    await browser.execute(() => Array.from(document.querySelectorAll('button'))
        .find(({ textContent }) => textContent === 'Manage presets')!.click());
    await browser.$(`${EDITOR} .pem-preset-row`).waitForExist({ timeout: 20_000 });
}

export async function getPresetEditorState(): Promise<PresetEditorState> {
    return browser.execute((editor: string) => {
        const modal = document.querySelector(editor);
        if (!modal) throw new Error('The editor of the presets is not open.');
        const texts = (selector: string) =>
            Array.from(modal.querySelectorAll(selector), ({ textContent }) => textContent ?? '');

        return {
            presets: texts('button.pem-preset-row .pem-preset-name'),
            deleted: texts('.pem-preset-row.is-deleted .pem-preset-name'),
            unsaved: texts('.pem-preset-row:has(.pem-preset-mark) .pem-preset-name'),
            selected: texts('.pem-preset-row[aria-current="true"] .pem-preset-name')[0],
            name: modal.querySelector<HTMLInputElement>('.pem-preset-head input')!.value,
            command: texts('.pem-pandoc-command-preview')[0] ?? '',
            problems: texts('.pem-pandoc-validation li'),
            status: texts('.pem-preset-status')[0],
            canSave: !modal.querySelector<HTMLButtonElement>('.pem-export-footer .mod-cta')!.disabled
        };
    }, EDITOR);
}

export async function selectPreset(name: string): Promise<void> {
    await browser.execute((editor: string, text: string) => {
        const row = Array.from(document.querySelectorAll<HTMLElement>(`${editor} button.pem-preset-row`))
            .find(item => item.querySelector('.pem-preset-name')?.textContent === text);
        if (!row) throw new Error(`There is no preset “${text}”.`);
        row.click();
    }, EDITOR, name);
}

export async function renamePreset(name: string): Promise<void> {
    await browser.execute((editor: string, text: string) => {
        const input = document.querySelector<HTMLInputElement>(`${editor} .pem-preset-head input`)!;
        input.value = text;
        input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }, EDITOR, name);
}

export async function savePresets(): Promise<void> {
    await clickInExportDialog('Save');
}

export async function waitForPresetEditor(isOpen: boolean): Promise<void> {
    await browser.$(EDITOR).waitForExist({
        reverse: !isOpen, timeout: 10_000, timeoutMsg: `Expected the editor of the presets to be ${isOpen ? 'open' : 'closed'}`
    });
}
