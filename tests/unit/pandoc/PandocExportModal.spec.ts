import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportModal } from '../../../src/pandoc/gui/obsidian/modals/PandocExportModal';
import type { PandocRunRequest, PandocRunResult } from '../../../src/pandoc/core/export/types';
import type { PandocSystemPort } from '../../../src/pandoc/core/ports';
import { createFace, createLibrary, HAN } from './pdf/pdfFixture';
import {
    clickButton,
    createApp,
    createDependencies,
    createRunResult,
    createSystem,
    recordNotices,
    recordQuestions
} from './guiFixture';

describe('PandocExportModal', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('updates the list of problems while the command is edited', async () => {
        const { modal } = await openModal();
        expect(problems(modal)).toEqual([]);

        const name = modal.contentEl.querySelector<HTMLInputElement>('.pem-pandoc-preset-actions input')!;
        const savedName = name.value;
        type(name, '');
        expect(problems(modal)).toContain('Give the preset a name.');

        type(name, savedName);
        expect(problems(modal)).toEqual([]);
    });

    it('shows the command which the export runs, without filters for syntax which the note does not have', async () => {
        const { modal, runExport } = await openModal(undefined, '{::P1} text');
        const command = modal.contentEl.querySelector('.pem-pandoc-command-preview')!.textContent;
        const { args } = runExport.mock.calls[0][0];

        for (const text of [command, args.join(' ')]) {
            expect(text).toContain('CustomLabelList.lua');
            expect(text).not.toContain('FencedDivExtendedSyntax.lua');
        }
    });

    it('keeps the value field of an option whose name was just typed', async () => {
        const { modal } = await openModal();
        button(modal, '+').click();
        const row = Array.from(modal.contentEl.querySelectorAll('.pem-pandoc-builder-row')).pop()!;
        const key = row.querySelector<HTMLInputElement>('.pem-pandoc-key-input')!;
        key.focus();
        type(key, '--columns');
        const value = row.querySelector<HTMLInputElement>('.pem-pandoc-value-cell input')!;
        expect(value.type).toBe('number');
        value.focus();
        await jest.advanceTimersByTimeAsync(200);

        expect(document.activeElement).toBe(value);
    });

    it('does not run Pandoc after it was closed', async () => {
        const { modal, runExport } = await openModal();
        const runs = runExport.mock.calls.length;

        const key = modal.contentEl.querySelector<HTMLInputElement>('.pem-pandoc-key-input')!;
        key.focus();
        key.blur();
        await jest.advanceTimersByTimeAsync(60);
        modal.close();
        await jest.advanceTimersByTimeAsync(5000);

        expect(runExport).toHaveBeenCalledTimes(runs);
    });

    it('does not run a queued preview after it was closed', async () => {
        const finishRuns: Array<() => void> = [];
        const { modal, runExport } = await openModal(() => new Promise(resolve => {
            finishRuns.push(() => resolve(createRunResult()));
        }));
        expect(runExport).toHaveBeenCalledTimes(1);

        button(modal, '+').click();
        await jest.advanceTimersByTimeAsync(5000);
        modal.close();
        finishRuns.forEach(finish => finish());
        await jest.advanceTimersByTimeAsync(5000);

        expect(runExport).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['closes the dialog', (modal: PandocExportModal) => modal.close()],
        ['stops it', (modal: PandocExportModal) => button(modal, 'Stop').click()]
    ])('ends the process of a preview when the user %s', async (_name, end) => {
        const { modal, runExport } = await openModal(() => new Promise(() => undefined));
        const [{ signal }] = runExport.mock.calls[0];
        expect(signal?.aborted).toBe(false);

        end(modal);

        expect(signal?.aborted).toBe(true);
    });

    it('cancels a running export with the dialog', async () => {
        const { modal, runExport } = await openModal();
        runExport.mockImplementation(() => new Promise(() => undefined));
        button(modal, 'Export').click();
        await jest.advanceTimersByTimeAsync(0);
        const [{ signal }] = runExport.mock.lastCall!;
        expect(signal?.aborted).toBe(false);

        button(modal, 'Cancel').click();

        expect(signal?.aborted).toBe(true);
    });

    it('asks for the name of the output file if only that is empty', async () => {
        const { modal } = await openModal();
        const name = modal.contentEl.querySelector<HTMLInputElement>('.pem-pandoc-output-file-name-input')!;

        type(name, '');

        expect(problems(modal)).toEqual(['Choose where to save the file.']);
        expect(modal.contentEl.querySelector('.pem-pandoc-command-preview')?.textContent).not.toContain(' -o ');
    });

    it('asks before it deletes a preset', async () => {
        const { questions, answer } = recordQuestions();
        const { modal, settings } = await openModal();
        const ids = () => settings.profiles.map(({ id }) => id);

        button(modal, 'Delete current').click();
        expect(questions[0].contentEl.textContent).toContain('“DOCX”');
        await answer('Cancel');
        expect(ids()).toContain('docx');

        button(modal, 'Delete current').click();
        await answer('Delete');
        await jest.advanceTimersByTimeAsync(0);
        expect(ids()).not.toContain('docx');
    });

    describe('with unsaved changes', () => {
        const openChanged = async () => {
            const opened = await openModal();
            type(nameInput(opened.modal), 'Report');
            return { ...opened, savedNames: () => opened.settings.profiles.map(({ name }) => name) };
        };

        it.each([
            ['Keep editing', true, false],
            ['Discard', false, false],
            ['Save', false, true]
        ])('asks before it closes: %s', async (choice, staysOpen, isSaved) => {
            const { questions, answer } = recordQuestions();
            const { modal, savedNames } = await openChanged();

            modal.close();
            modal.close();
            expect(questions).toHaveLength(1);
            expect(questions[0].contentEl.textContent).toContain('“DOCX”');
            await answer(choice);
            await jest.advanceTimersByTimeAsync(0);

            expect(modal.contentEl.childElementCount > 0).toBe(staysOpen);
            expect(savedNames().includes('Report')).toBe(isSaved);
        });

        it('stays open if they cannot be saved', async () => {
            const notices = recordNotices();
            const { answer } = recordQuestions();
            const { modal } = await openChanged();
            type(nameInput(modal), '');

            modal.close();
            await answer('Save');
            await jest.advanceTimersByTimeAsync(0);

            expect(notices).toEqual(['Before the preset can be saved:\n• Give the preset a name.']);
            expect(modal.contentEl.childElementCount).toBeGreaterThan(0);
        });

        it('offers to save them after an export, instead of a question', async () => {
            const notices = recordNotices();
            const { questions } = recordQuestions();
            const { modal, savedNames } = await openChanged();

            button(modal, 'Export').click();
            await jest.advanceTimersByTimeAsync(100);

            expect(questions).toEqual([]);
            expect(modal.contentEl.childElementCount).toBe(0);
            expect(savedNames()).not.toContain('Report');
            const notice = notices.find(content => typeof content !== 'string' && /only used/.test(content.textContent!));
            clickButton(notice as DocumentFragment, 'Save to preset');
            expect(savedNames()).toContain('Report');
        });
    });

    it('goes on after Pandoc was installed, without being opened again', async () => {
        let isInstalled = false;
        const { modal, runExport } = await openModal(undefined, '', {
            findProgram: async name => isInstalled ? name : undefined
        });
        expect(modal.contentEl.textContent).toContain('Pandoc is needed to export.');
        expect(runExport).not.toHaveBeenCalled();

        isInstalled = true;
        button(modal, 'Check again').click();
        await jest.advanceTimersByTimeAsync(1000);

        expect(runExport).toHaveBeenCalledTimes(1);
        expect(modal.contentEl.textContent).not.toContain('Pandoc is needed to export.');
    });

    it('lets the user choose a font for a Chinese PDF, and remembers it', async () => {
        const { modal, runExport, settings } = await openModal(undefined, '中文', {}, 'pdf');
        const command = () => modal.contentEl.querySelector('.pem-pandoc-command-preview')!.textContent!;
        expect(command()).toContain('--pdf-engine=xelatex');
        expect(command()).toContain('CJKmainfont=First Han');

        modal.contentEl.querySelector<HTMLButtonElement>('.pem-pandoc-font-picker-button')!.click();
        await jest.advanceTimersByTimeAsync(0);
        const options = Array.from(modal.contentEl.querySelectorAll<HTMLElement>('[role="option"]'));
        expect(options.map(option => option.textContent)).toEqual(['First Han中文', 'Second Han中文']);
        options[1].click();
        await jest.advanceTimersByTimeAsync(1000);

        expect(settings.pdfFonts).toEqual({ 'zh-Hans': 'Second Han' });
        expect(command()).toContain('CJKmainfont=Second Han');
        expect(runExport.mock.lastCall![0].args).toContain('CJKmainfont=Second Han');
    });

    it('has no font picker for other files and notes', async () => {
        for (const [source, profile] of [['中文', 'docx'], ['Text', 'pdf']]) {
            const { modal } = await openModal(undefined, source, {}, profile);
            expect(modal.contentEl.querySelector('.pem-pandoc-font-picker')).toBeNull();
        }
    });
});

/** `run` stands for the calls of Pandoc which write a file, unlike those for the list of options. */
async function openModal(
    run: (request: PandocRunRequest) => Promise<PandocRunResult> = async () => createRunResult(),
    source = '',
    system: Partial<PandocSystemPort> = {},
    lastExportProfileId = 'docx'
) {
    const runExport = jest.fn(run);
    const runProcess = async (request: PandocRunRequest) =>
        request.args.includes('-o') ? runExport(request) : createRunResult();
    const settings = normalizePandocExportSettings({ enabled: true, openOutputFile: false, lastExportProfileId });
    const plugin = {
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' },
        settings: { pandocExport: settings },
        saveSettings: async () => undefined
    } as never;
    const file = { path: 'note.md', name: 'note.md', basename: 'note' } as never;
    const modal = new PandocExportModal(plugin, file, createDependencies({
        system: createSystem({ runProcess, readText: async () => source, ...system }),
        fontLibrary: createLibrary(createFace('Latin', ''), createFace('First Han', HAN), createFace('Second Han', HAN))
    }));
    document.body.appendChild(modal.containerEl);
    modal.open();
    await jest.advanceTimersByTimeAsync(1000);

    return { modal, runExport, settings };
}

function nameInput(modal: PandocExportModal): HTMLInputElement {
    return modal.contentEl.querySelector<HTMLInputElement>('.pem-pandoc-preset-actions input')!;
}

function problems(modal: PandocExportModal): string[] {
    return Array.from(modal.contentEl.querySelectorAll('.pem-pandoc-validation li'))
        .map(item => item.textContent ?? '');
}

function button(modal: PandocExportModal, text: string): HTMLButtonElement {
    return Array.from(modal.contentEl.querySelectorAll('button')).find(item => item.textContent === text)!;
}

function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
}
