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
        expect(pane.container.textContent).toBe('Rendering preview...');
        expect(button.disabled).toBe(true);

        await finish({ status: 'ready' });

        expect(statusOf(root)).toBe('Preview ready');
        expect(button.disabled).toBe(false);
        expect(button.textContent).toBe('Refresh');
    });

    it('runs the latest of the previews which were asked for meanwhile', async () => {
        const { finish, pane, refresh, root } = createPaneWithPendingRun();
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
        expect(statusOf(root)).toBe('Preview pending');
        expect(refresh).toHaveBeenCalledTimes(1);

        await finish({ status: 'ready' });
        await jest.advanceTimersByTimeAsync(0);

        expect(refresh).toHaveBeenCalledTimes(2);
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

    it('can be refreshed again after a preview which was stopped', async () => {
        const { pane, button, refresh } = createPane(async () => ({ status: 'superseded' }));

        pane.refreshAfter(0);
        await jest.advanceTimersByTimeAsync(0);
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
    const pane = new ExportPreviewPane(root, { refresh, debounceMs: () => 100 });

    return { root, refresh, pane, button: root.querySelector('button')! };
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
