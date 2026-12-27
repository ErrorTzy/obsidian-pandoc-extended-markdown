import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { renderPdfPreview } from '../../../src/pandoc/gui/obsidian/renderers/pdfRenderer';
import { createPreviewArea } from './guiFixture';

interface FakeTask {
    promise: Promise<void>;
    cancel: jest.Mock;
    fail: (error: Error) => void;
}

const mockPdfJs = { getDocument: jest.fn<(source: { data: Uint8Array }) => unknown>() };
jest.mock('obsidian', () => ({
    ...jest.requireActual<object>('obsidian'),
    loadPdfJs: async () => mockPdfJs
}));

describe('renderPdfPreview', () => {
    let tasks: FakeTask[];
    let renderOptions: Array<Record<string, unknown>>;
    let destroy: jest.Mock;
    let context: object;

    beforeEach(() => {
        tasks = [];
        renderOptions = [];
        destroy = jest.fn(async () => undefined);
        context = {};
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
        mockPdfJs.getDocument.mockReturnValue({
            destroy,
            promise: Promise.resolve({
                numPages: 3,
                getPage: async () => ({
                    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
                    render: (options: Record<string, unknown>) => {
                        renderOptions.push(options);
                        tasks.push(createTask());
                        return tasks[tasks.length - 1];
                    }
                })
            })
        });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('draws on a 2D context, which every PDF.js of Obsidian accepts', async () => {
        const { area } = await render();

        expect(mockPdfJs.getDocument).toHaveBeenCalledWith({ data: new Uint8Array([1, 2, 3]) });
        expect(Object.keys(renderOptions[0]).sort()).toEqual(['canvasContext', 'transform', 'viewport']);
        expect(renderOptions[0].canvasContext).toBe(context);
        expect(renderOptions[0].viewport).toEqual({ width: 810, height: 1080 });
        expect(area.container.querySelectorAll('canvas.pem-pandoc-pdf-page')).toHaveLength(1);
        expect(area.toolbar.center.textContent).toBe('Pageof 3');
    });

    it('leaves no global behind, where the PDF viewer of Obsidian would find it', async () => {
        const before = Object.getOwnPropertyNames(window).sort();

        await render();

        expect(Object.getOwnPropertyNames(window).sort()).toEqual(before);
        expect('pdfjsWorker' in globalThis).toBe(false);
    });

    it('stops drawing a page when another one is shown', async () => {
        const { area } = await render();

        showPage(area.toolbar.center, 2);
        await flush();

        expect(tasks).toHaveLength(2);
        expect(tasks[0].cancel).toHaveBeenCalledTimes(1);
        expect(tasks[1].cancel).not.toHaveBeenCalled();
        expect(area.container.querySelectorAll('canvas')).toHaveLength(1);
    });

    it('frees the document and stops drawing when the preview ends', async () => {
        const { dispose } = await render();
        expect(destroy).not.toHaveBeenCalled();

        dispose();

        expect(destroy).toHaveBeenCalledTimes(1);
        expect(tasks[0].cancel).toHaveBeenCalledTimes(1);
    });

    it('only reports a draw which failed, not one which it stopped', async () => {
        const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { area } = await render();

        showPage(area.toolbar.center, 2);
        await flush();
        expect(tasks[0].cancel).toHaveBeenCalledTimes(1);
        expect(errors).not.toHaveBeenCalled();

        const failure = new Error('Invalid page');
        tasks[1].fail(failure);
        await flush();
        expect(errors).toHaveBeenCalledWith('PDF preview page render failed', failure);
    });
});

/** A draw which does not end, unless it fails or is stopped as PDF.js stops it. */
function createTask(): FakeTask {
    let fail: (error: Error) => void = () => undefined;
    const promise = new Promise<void>((_resolve, reject) => {
        fail = reject;
    });
    const stopped = Object.assign(new Error('Rendering cancelled, page 1'), { name: 'RenderingCancelledException' });

    return { promise, fail, cancel: jest.fn(() => fail(stopped)) };
}

async function render() {
    const area = createPreviewArea();
    const disposers: Array<() => void> = [];
    await renderPdfPreview({
        ...area,
        artifact: { rendererId: 'pdf', filePath: '/tmp/preview.pdf' },
        readText: async () => '',
        readBinary: async () => new Uint8Array([1, 2, 3]),
        onDispose: dispose => disposers.push(dispose)
    });

    return { area, dispose: () => disposers.forEach(dispose => dispose()) };
}

function showPage(pageControls: HTMLElement, pageNumber: number): void {
    const input = pageControls.querySelector('input')!;
    input.value = String(pageNumber);
    input.dispatchEvent(new Event('change'));
}

function flush(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve));
}
