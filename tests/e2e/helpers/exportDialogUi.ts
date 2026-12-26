import { browser } from '@wdio/globals';

import { closeOpenModals } from './pandocPresetUi';
import { createOrReplaceFile, openFileInActiveLeaf } from './pandocSyntaxParity';

const DIALOG = '.pem-export-modal';
const PREVIEW_TIMEOUT_MS = 90_000;

export type FileTypeTile = 'word' | 'pdf' | 'web' | 'slides' | 'more';

/** What the export dialog shows. */
export interface ExportDialogState {
    title: string;
    tile?: string;
    /** The presets of the file type. Empty while there is only an unchanged built-in one. */
    presets: string[];
    preset?: string;
    name: string;
    extension: string;
    folder: string;
    command: string;
    problems: string[];
    footerProblem: string;
    /** The bar above the footer. */
    strip: string;
    preview: string;
    /** The options in the left column, as they are named there. */
    options: string[];
}

export async function openExportDialog(notePath: string, text = '# Pandoc preset workflow\n'): Promise<void> {
    await closeOpenModals();
    await createOrReplaceFile(notePath, text);
    await openFileInActiveLeaf(notePath);
    await browser.waitUntil(() => browser.execute((path: string) =>
        // @ts-ignore
        app.workspace.getActiveFile()?.path === path, notePath));
    await runExportCommand();
}

/** Opens the dialog for the note which is open. */
export async function runExportCommand(): Promise<void> {
    await browser.execute(() => {
        // @ts-ignore
        app.commands.executeCommandById('pandoc-extended-markdown:pandoc-export');
    });
    await browser.$(`${DIALOG} .pem-export-footer`).waitForExist({ timeout: 20_000 });
}

export async function hasExportDialog(): Promise<boolean> {
    return browser.$(DIALOG).isExisting();
}

export async function waitForExportDialog(isOpen: boolean): Promise<void> {
    await browser.$(DIALOG).waitForExist({
        reverse: !isOpen, timeout: 20_000, timeoutMsg: `Expected the export dialog to be ${isOpen ? 'open' : 'closed'}`
    });
}

/** The command is read from “Simple”, or from “In use” of “All options”. */
export async function getExportDialogState(): Promise<ExportDialogState> {
    return browser.execute((dialog: string) => {
        const modal = document.querySelector(dialog);
        if (!modal) throw new Error('The export dialog is not open.');
        const texts = (selector: string) =>
            Array.from(modal.querySelectorAll(selector), ({ textContent }) => textContent ?? '');
        const text = (selector: string) => texts(selector)[0] ?? '';
        const preset = modal.querySelector<HTMLSelectElement>('select[aria-label="Preset"]');

        return {
            title: text('.modal-title'),
            tile: modal.querySelector<HTMLElement>('.pem-export-tile[aria-pressed="true"]')?.dataset.tile,
            presets: Array.from(preset?.options ?? [], option => option.text),
            preset: preset?.selectedOptions[0]?.text,
            name: modal.querySelector<HTMLInputElement>('.pem-export-name')!.value,
            extension: text('.pem-export-extension'),
            folder: text('.pem-export-folder-name'),
            command: text('.pem-pandoc-command-preview'),
            problems: texts('.pem-pandoc-validation li'),
            footerProblem: text('.pem-export-footer-problem'),
            strip: text('.pem-export-strip'),
            preview: text('.pem-pandoc-preview-body'),
            options: texts('.pem-export-options .pem-export-setting-name, .pem-export-options .pem-export-option-name')
        };
    }, DIALOG);
}

export async function waitForExportDialogState(
    isExpected: (state: ExportDialogState) => boolean,
    message: string
): Promise<void> {
    await browser.waitUntil(async () => isExpected(await getExportDialogState()), {
        timeout: 20_000, timeoutMsg: `Expected ${message}`
    });
}

export async function waitForPreview(status = 'Preview ready'): Promise<void> {
    await browser.waitUntil(() => browser.execute((expected: string) =>
        document.querySelector('.pem-pandoc-preview-status')?.textContent === expected, status), {
        timeout: PREVIEW_TIMEOUT_MS, timeoutMsg: `Expected “${status}”`
    });
}

/** Clicks a button, which can also be named by its label. */
export async function clickInExportDialog(name: string, selector = 'button'): Promise<void> {
    await browser.execute((dialog: string, text: string, buttons: string) => {
        const button = Array.from(document.querySelectorAll<HTMLElement>(`${dialog} ${buttons}`))
            .find(item => [item.textContent, item.getAttribute('aria-label')].includes(text));
        if (!button) throw new Error(`There is no “${text}” in the export dialog.`);
        button.click();
    }, DIALOG, name, selector);
}

export async function chooseFileType(tile: FileTypeTile, menuItem?: string): Promise<void> {
    await browser.$(`${DIALOG} [data-tile="${tile}"]`).click();
    if (menuItem) await chooseMenuItem(menuItem);
}

export async function choosePreset(name: string): Promise<void> {
    await browser.$(`${DIALOG} select[aria-label="Preset"]`).selectByVisibleText(name);
}

export async function choosePresetAction(title: string): Promise<void> {
    await clickInExportDialog('Preset actions');
    await chooseMenuItem(title);
}

/** The items of the menu of presets, and whether they can be chosen. */
export async function getPresetActions(): Promise<Record<string, boolean>> {
    await clickInExportDialog('Preset actions');
    await browser.$('.menu .menu-item').waitForExist();
    const actions = await browser.execute(() => Object.fromEntries(
        Array.from(document.querySelectorAll('.menu .menu-item'), item => [
            item.querySelector('.menu-item-title')?.textContent ?? '', !item.classList.contains('is-disabled')
        ])
    ));
    await browser.keys('Escape');
    await browser.$('.menu').waitForExist({ reverse: true });
    return actions;
}

/** Fills in the form which asks for the name of a preset. */
export async function submitPresetName(name: string): Promise<void> {
    const input = browser.$(`${DIALOG} .pem-export-presets input`);
    await input.setValue(name);
    await browser.keys('Enter');
}

export async function showAllOptions(page = 'set'): Promise<void> {
    await browser.$(`${DIALOG} .pem-export-views button:nth-child(2)`).click();
    await browser.$(`${DIALOG} [data-page="${page}"]`).click();
}

export async function showSimpleOptions(): Promise<void> {
    await browser.$(`${DIALOG} .pem-export-views button:nth-child(1)`).click();
}

/** Types a value into the field which has a label. */
export async function typeInExportDialog(label: string, value: string): Promise<void> {
    await typeInto(`input[aria-label="${label}"]`, value);
}

export async function typeOutputName(name: string): Promise<void> {
    await typeInto('.pem-export-name', name);
}

/** Changes one of the files and formats. */
export async function typeFileOption(field: 'from' | 'to' | 'output', value: string): Promise<void> {
    await showAllOptions();
    await typeInto(`[data-field="${field}"] ${field === 'output' ? '.pem-pandoc-output-file-name-input' : 'input'}`, value);
}

export async function getFileOption(field: 'from' | 'to' | 'output'): Promise<string | undefined> {
    return browser.execute((dialog: string, name: string) => document.querySelector<HTMLInputElement>(
        `${dialog} [data-field="${name}"] ${name === 'output' ? '.pem-pandoc-output-file-name-input' : 'input'}`
    )?.value, DIALOG, field);
}

export async function toggleOption(label: string): Promise<void> {
    await browser.execute((dialog: string, name: string) => {
        const control = document.querySelector<HTMLElement>(`${dialog} input[type="checkbox"][aria-label="${name}"]`);
        if (!control) throw new Error(`There is no switch “${name}”.`);
        control.click();
    }, DIALOG, label);
}

async function typeInto(selector: string, value: string): Promise<void> {
    await browser.execute((dialog: string, target: string, text: string) => {
        const input = document.querySelector<HTMLInputElement>(`${dialog} ${target}`);
        if (!input) throw new Error(`There is no field ${target}.`);
        input.focus();
        input.value = text;
        input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }, DIALOG, selector, value);
}

/** Adds a preset for a type of file in the editor of the presets. */
export async function addPreset(fileType: string): Promise<void> {
    await clickInExportDialog('New preset');
    await chooseMenuItem(fileType);
}

async function chooseMenuItem(title: string): Promise<void> {
    await browser.$('.menu').waitForExist();
    await browser.execute((text: string) => {
        const item = Array.from(document.querySelectorAll<HTMLElement>('.menu .menu-item'))
            .find(candidate => candidate.querySelector('.menu-item-title')?.textContent === text);
        if (!item || item.classList.contains('is-disabled')) throw new Error(`“${text}” cannot be chosen.`);
        item.click();
    }, title);
}
