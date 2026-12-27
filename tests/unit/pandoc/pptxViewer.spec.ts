import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { loadPptxViewer, renderPptxPreview } from '../../../src/pandoc/gui/obsidian/renderers/pptxRenderer';
import { createPreviewArea } from './guiFixture';

type TestWindow = typeof window & Record<string, unknown>;

/** What the fake library saw on the window while it worked, and what it was asked to do. */
const mockSeen: { globals: Array<Record<string, unknown>>; destroyed: number; duringRender?: () => void } = {
    globals: [],
    destroyed: 0
};

/** Like pptxviewjs: it sets globals when it loads and when it opens a file, and reads them later. */
jest.mock('pptxviewjs', () => {
    const page = window as unknown as Record<string, unknown>;
    page.FileReader = class {};
    page.Logger = class {};
    page.JSZip = 'JSZip of pptxviewjs';
    page.Chart = 'stub';
    const see = () => mockSeen.globals.push(Object.fromEntries(
        ['Logger', 'JSZip', 'Chart', 'currentZipData'].map(name => [name, page[name]])
    ));
    const nextTask = () => new Promise(resolve => setTimeout(resolve));

    return {
        PPTXViewer: class {
            async loadFile(data: Uint8Array) {
                see();
                await nextTask();
                page.currentZipData = data;
            }

            async render() {
                await nextTask();
                mockSeen.duringRender?.();
                see();
            }

            getSlideCount() {
                return 3;
            }

            destroy() {
                mockSeen.destroyed++;
            }
        }
    };
});

const FILE = new Uint8Array([1, 2, 3]);
const page = window as TestWindow;
/** Ends the previews of a test, as the dialog does when it closes. */
let disposers: Array<() => void> = [];

describe('the globals of pptxviewjs', () => {
    beforeEach(() => {
        mockSeen.globals = [];
        mockSeen.destroyed = 0;
        mockSeen.duringRender = undefined;
    });

    afterEach(() => {
        disposers.splice(0).forEach(dispose => dispose());
    });

    it('leaves the FileReader of Obsidian and other plugins alone', async () => {
        const original = window.FileReader;

        expect(await loadPptxViewer()).toHaveProperty('PPTXViewer');
        expect(window.FileReader).toBe(original);
    });

    it('are not on the window after it is loaded, or after a preview', async () => {
        const before = globalNames();

        await loadPptxViewer();
        expect(globalNames()).toEqual(before);

        await render();
        expect(globalNames()).toEqual(before);
    });

    it('are there while it works, except for the stub of chart.js', async () => {
        await render();

        expect(mockSeen.globals).toHaveLength(2);
        expect(mockSeen.globals[0].JSZip).toBe('JSZip of pptxviewjs');
        expect(mockSeen.globals[0].Logger).toBeInstanceOf(Function);
        // Set when it opened the file, and read when it draws a slide.
        expect(mockSeen.globals[1].currentZipData).toBe(FILE);
        expect(mockSeen.globals.map(({ Chart }) => Chart)).toEqual([undefined, undefined]);
    });

    it('stay until all slides are drawn which it draws at the same time', async () => {
        const before = globalNames();
        const { area } = await render();

        showSlide(area.toolbar.center, 2);
        showSlide(area.toolbar.center, 3);
        await nextTasks();

        expect(mockSeen.globals.slice(2).map(({ JSZip }) => JSZip)).toEqual(['JSZip of pptxviewjs', 'JSZip of pptxviewjs']);
        expect(globalNames()).toEqual(before);
    });

    it('do not replace or remove what other code has put on the window', async () => {
        page.JSZip = 'JSZip of another plugin';
        mockSeen.duringRender = () => {
            page.MathJax = 'loaded meanwhile';
        };

        await render();

        expect(page.JSZip).toBe('JSZip of another plugin');
        expect(page.MathJax).toBe('loaded meanwhile');
        delete page.JSZip;
        delete page.MathJax;
    });

    it('do not keep the file after the preview has ended', async () => {
        await render();
        disposers.splice(0).forEach(dispose => dispose());
        expect(mockSeen.destroyed).toBe(1);

        await render();

        // What the library saw when it opened the second file.
        expect(mockSeen.globals[2].currentZipData).toBeUndefined();
    });
});

async function render() {
    const area = createPreviewArea();
    await renderPptxPreview({
        ...area,
        artifact: { rendererId: 'pptx', filePath: '/tmp/preview.pptx' },
        readText: async () => '',
        readBinary: async () => FILE,
        onDispose: dispose => disposers.push(dispose)
    });

    return { area };
}

function globalNames(): string[] {
    return Object.getOwnPropertyNames(window).sort();
}

function showSlide(pageControls: HTMLElement, slideNumber: number): void {
    const input = pageControls.querySelector('input')!;
    input.value = String(slideNumber);
    input.dispatchEvent(new Event('change'));
}

async function nextTasks(): Promise<void> {
    for (let count = 0; count < 5; count++) await new Promise(resolve => setTimeout(resolve));
}
