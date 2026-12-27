import { jest } from '@jest/globals';
import { Menu } from 'obsidian';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportModal } from '../../../src/pandoc/gui/obsidian/modals/PandocExportModal';
import type { PandocExportSettings, PandocRunRequest, PandocRunResult } from '../../../src/pandoc/core/export/types';
import type { PandocDesktopPort, PandocSystemPort } from '../../../src/pandoc/core/ports';
import { createApp, createDependencies, createDesktop, createRunResult, createSystem } from './guiFixture';
import { createFace, createLibrary, HAN } from './pdf/pdfFixture';

/** After this, “All options” searches for what was typed. */
const SEARCH_DELAY_MS = 100;

export interface ExportDialogRequest {
    /** Stands for the calls of Pandoc which write a file, unlike those for the list of options. */
    run?: (request: PandocRunRequest) => Promise<PandocRunResult>;
    source?: string;
    system?: Partial<PandocSystemPort>;
    desktop?: Partial<PandocDesktopPort>;
    settings?: Partial<PandocExportSettings>;
    /** The preset which was used last. */
    preset?: string;
}

/** Opens the dialog for `Papers/note.md`, and waits for the first preview. Needs fake timers. */
export async function openExportDialog(request: ExportDialogRequest = {}) {
    const { run = async () => createRunResult(), source = '', system, desktop, preset = 'docx' } = request;
    const runExport = jest.fn(run);
    const runProcess = async (process: PandocRunRequest) =>
        process.args.includes('-o') ? runExport(process) : createRunResult();
    const settings = normalizePandocExportSettings({
        enabled: true, afterExport: 'message', lastExportProfileId: preset, ...request.settings
    });
    const saveSettings = jest.fn(async () => undefined);
    const plugin = {
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' },
        settings: { pandocExport: settings },
        saveSettings
    } as never;
    const file = { path: 'Papers/note.md', name: 'note.md', basename: 'note' } as never;
    const modal = new PandocExportModal(plugin, file, createDependencies({
        system: createSystem({ runProcess, readText: async () => source, ...system }),
        desktop: createDesktop(desktop),
        fontLibrary: createLibrary(createFace('Latin', ''), createFace('First Han', HAN), createFace('Second Han', HAN))
    }));
    document.body.appendChild(modal.containerEl);
    modal.open();
    await jest.advanceTimersByTimeAsync(1000);

    return { modal, runExport, saveSettings, settings, ui: createExportDialogDriver(modal) };
}

export type ExportDialogDriver = ReturnType<typeof createExportDialogDriver>;

/** Finds and uses the controls as people see them. */
export function createExportDialogDriver({ contentEl }: Pick<PandocExportModal, 'contentEl'>) {
    const find = <T extends HTMLElement = HTMLElement>(selector: string) => contentEl.querySelector<T>(selector);
    const all = (selector: string) => Array.from(contentEl.querySelectorAll<HTMLElement>(selector));
    const texts = (selector: string) => all(selector).map(({ textContent }) => textContent ?? '');
    /** The first match, as buttons can also be named by their label. */
    const button = (name: string) => all('button').find(item =>
        item.textContent === name || item.getAttribute('aria-label') === name) as HTMLButtonElement;
    const control = <T extends HTMLElement = HTMLInputElement>(label: string) => find<T>(
        `input[aria-label="${label}"], select[aria-label="${label}"]`
    )!;
    const option = (name: string) => all('.pem-export-option').find(item =>
        item.querySelector('.pem-export-option-name')?.textContent === name)!;

    return {
        find,
        all,
        texts,
        button,
        control,
        option,
        click: (name: string) => button(name).click(),
        chooseType: (tile: string) => find(`[data-tile="${tile}"]`)!.click(),
        showAll: () => all('.pem-export-views button')[1].click(),
        showSimple: () => all('.pem-export-views button')[0].click(),
        showPage: (page: string) => find(`[data-page="${page}"]`)!.click(),
        /** Types a word, and waits until the list shows what was found. */
        search: (text: string) => {
            type(control('Search all options'), text);
            jest.advanceTimersByTime(SEARCH_DELAY_MS);
        },
        select: (label: string, text: string) => {
            const select = control<HTMLSelectElement>(label);
            select.value = Array.from(select.options).find(item => item.text === text)!.value;
            select.dispatchEvent(new Event('change'));
        },
        toggle: (label: string) => control(label).click(),
        valueOf: (label: string) => {
            const select = control<HTMLSelectElement>(label);
            return select.selectedOptions[0]?.text;
        },
        command: () => {
            const page = find('[data-page][aria-current="true"]');
            const element = () => find('.pem-pandoc-command-preview');
            if (element()) return element()!.textContent!;
            // In “All options”, the command is below the options which are set.
            find('[data-page="set"]')!.click();
            const text = element()!.textContent!;
            page?.click();
            return text;
        },
        problems: () => texts('.pem-pandoc-validation li'),
        name: () => find<HTMLInputElement>('.pem-export-name')!
    };
}

/** The titles of the menu which was shown last. */
export function menuTitles(): string[] {
    return shownItems().map(({ title }) => title);
}

export function chooseFromMenu(title: string): void {
    const item = shownItems().find(candidate => candidate.title === title);
    if (!item || item.isDisabled) throw new Error(`“${title}” cannot be chosen from: ${menuTitles().join(', ')}`);
    item.click();
}

export function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

function shownItems(): Array<{ title: string; isDisabled: boolean; click: () => void }> {
    return (Menu as unknown as { shown: { items: never[] } }).shown.items;
}
