import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core';
import { PandocExportModal } from '../../../src/pandoc/gui/obsidian/modals/ExportModal';
import { createApp, createDependencies, createExportSystem, createRunResult } from './guiFixture';

describe('PandocExportModal', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = '';
    });

    it('updates the list of problems while the command is edited', async () => {
        const { modal } = await openModal();
        expect(problems(modal)).toEqual([]);

        const name = modal.contentEl.querySelector<HTMLInputElement>('.pem-pandoc-preset-actions input')!;
        const savedName = name.value;
        type(name, '');
        expect(problems(modal)).toContain('Preset name is required.');

        type(name, savedName);
        expect(problems(modal)).toEqual([]);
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
        const { modal, runProcess } = await openModal();
        const runs = runProcess.mock.calls.length;

        const key = modal.contentEl.querySelector<HTMLInputElement>('.pem-pandoc-key-input')!;
        key.focus();
        key.blur();
        await jest.advanceTimersByTimeAsync(60);
        modal.close();
        await jest.advanceTimersByTimeAsync(5000);

        expect(runProcess).toHaveBeenCalledTimes(runs);
    });

    it('does not run a queued preview after it was closed', async () => {
        const finishRuns: Array<() => void> = [];
        const { modal, runProcess } = await openModal(() => new Promise(resolve => {
            finishRuns.push(() => resolve(createRunResult()));
        }));
        expect(runProcess).toHaveBeenCalledTimes(1);

        button(modal, '+').click();
        await jest.advanceTimersByTimeAsync(5000);
        modal.close();
        finishRuns.forEach(finish => finish());
        await jest.advanceTimersByTimeAsync(5000);

        expect(runProcess).toHaveBeenCalledTimes(1);
    });
});

async function openModal(run: () => Promise<ReturnType<typeof createRunResult>> = async () => createRunResult()) {
    const runProcess = jest.fn(run);
    const plugin = {
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' },
        settings: { pandocExport: normalizePandocExportSettings({ enabled: true }) },
        saveSettings: async () => undefined
    } as never;
    const file = { path: 'note.md', name: 'note.md', basename: 'note' } as never;
    const modal = new PandocExportModal(plugin, file, createDependencies({
        exportSystem: createExportSystem({ runProcess })
    }));
    document.body.appendChild(modal.containerEl);
    modal.open();
    await jest.advanceTimersByTimeAsync(1000);

    return { modal, runProcess };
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
