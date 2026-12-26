import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { ExportPreviewPane } from '../../../src/pandoc/gui/obsidian/modals/ExportPreviewPane';
import type { PandocPreviewResult } from '../../../src/pandoc/core/preview/previewWorkflow';
import { createContainer } from './guiFixture';

describe('ExportPreviewPane', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('waits after a change, and then runs one preview', async () => {
        const { pane, refresh } = createPane(async () => ({ status: 'ready' }));

        pane.refreshAfter();
        await jest.advanceTimersByTimeAsync(99);
        pane.refreshAfter();
        await jest.advanceTimersByTimeAsync(99);
        expect(refresh).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);

        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('shows that a preview runs, and its result', async () => {
        const { finish, pane, root, button } = createPaneWithPendingRun();
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);

        expect(statusOf(root)).toBe('Refreshing...');
        expect(pane.container.querySelector('p')?.textContent).toBe('Rendering preview...');
        expect(button.disabled).toBe(true);

        await finish({ status: 'ready' });

        expect(statusOf(root)).toBe('Preview ready');
        expect(button.disabled).toBe(false);
        expect(button.getAttribute('aria-label')).toBe('Refresh');
    });

    it('does not run Pandoc while it is hidden, and catches up afterwards', async () => {
        const { pane, refresh } = createPane(async () => ({ status: 'ready' }));
        pane.setHidden(true);
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(500);
        expect(refresh).not.toHaveBeenCalled();

        pane.setHidden(false);
        await jest.advanceTimersByTimeAsync(0);
        expect(refresh).toHaveBeenCalledTimes(1);
        pane.setHidden(true);
        pane.setHidden(false);
        await jest.advanceTimersByTimeAsync(0);
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('stops a preview for the latest of those which were asked for meanwhile', async () => {
        const { finish, pane, refresh, root, stop } = createPaneWithPendingRun();
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        expect(statusOf(root)).toBe('Preview pending');
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(stop).toHaveBeenCalled();

        await finish({ status: 'superseded' });
        await jest.advanceTimersByTimeAsync(0);

        expect(refresh).toHaveBeenCalledTimes(2);
    });

    it('explains a problem, above a preview which can be shown', async () => {
        const problem = { id: 'characters-missing' as const, title: 'Missing', explanation: '', actions: ['choose-font' as const] };
        const results: PandocPreviewResult[] = [{ status: 'failed', error: 'raw', problem }, { status: 'ready', problem }];
        const { pane, root, solve } = createPane(async () => {
            pane.container.empty();
            pane.container.createDiv({ text: 'Page' });
            return results.shift()!;
        });
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        expect(pane.container.textContent).toBe('MissingChoose a font');

        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        expect(pane.container.textContent).toBe('Page');
        expect(root.querySelectorAll('.pem-pandoc-problem')).toHaveLength(1);
        root.querySelector<HTMLButtonElement>('.pem-pandoc-problem button')!.click();
        expect(solve).toHaveBeenCalledWith('choose-font');
    });

    it('shows an error in place of the preview and its controls', async () => {
        const { pane, root } = createPane(async () => {
            pane.toolbar.left.createDiv({ text: 'Zoom' });
            pane.container.createDiv({ text: 'Half of a page' });
            throw new Error('Broken file');
        });

        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);

        expect(statusOf(root)).toBe('Preview failed');
        expect(pane.container.textContent).toBe('Broken file');
        expect(pane.toolbar.left.textContent).toBe('');
    });

    it('can be stopped, and refreshed again', async () => {
        const { finish, pane, button, refresh, root, stop } = createPaneWithPendingRun();

        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.container.querySelector('button')!.click();
        expect(stop).toHaveBeenCalledTimes(1);
        await finish({ status: 'superseded' });

        expect(statusOf(root)).toBe('Preview stopped');
        expect(pane.container.textContent).toBe('The preview was stopped.');
        expect(button.disabled).toBe(false);
        button.click();
        await jest.advanceTimersByTimeAsync(0);

        expect(refresh).toHaveBeenCalledTimes(2);
    });

    it('does not run after it was closed', async () => {
        const { finish, pane, refresh } = createPaneWithPendingRun();
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.dispose();
        await finish({ status: 'superseded' });
        await jest.advanceTimersByTimeAsync(1000);

        expect(refresh).toHaveBeenCalledTimes(1);
    });
});

function createPane(run: () => Promise<PandocPreviewResult>) {
    const root = createContainer();
    const refresh = jest.fn(run);
    const stop = jest.fn();
    const solve = jest.fn();
    const pane = new ExportPreviewPane(root, { refresh, stop, solve, debounceMs: () => 100 });

    return { root, refresh, stop, solve, pane, button: root.querySelector('button')! };
}

function createPaneWithPendingRun() {
    let resolveRun: (result: PandocPreviewResult) => void = () => undefined;
    const finish = async (result: PandocPreviewResult) => {
        resolveRun(result);
        await jest.advanceTimersByTimeAsync(0);
    };

    return {
        ...createPane(() => new Promise(resolve => {
            resolveRun = resolve;
        })),
        finish
    };
}

function statusOf(root: HTMLElement): string | null | undefined {
    return root.querySelector('.pem-pandoc-preview-status')?.textContent;
}
