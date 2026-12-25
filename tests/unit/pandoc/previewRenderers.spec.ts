import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { PandocPreviewArtifact } from '../../../src/pandoc/core/preview/types';
import { ObsidianPandocPreviewRendererPort } from '../../../src/pandoc/gui/obsidian/renderers/rendererPort';
import { createPreviewArea } from './guiFixture';

const mockEpubBook = {
    ready: Promise.resolve(),
    locations: {
        cfiFromLocation: () => undefined,
        generate: async () => undefined,
        length: () => 4
    },
    renderTo: jest.fn((_element: HTMLElement, _options: object) => ({ display: async () => undefined })),
    destroy: jest.fn()
};
jest.mock('epubjs', () => ({ __esModule: true, default: () => mockEpubBook }));

const mockDocx = {
    renderAsync: async (_data: ArrayBuffer, preview: HTMLElement) => {
        preview.innerHTML = `<div class="pem-pandoc-docx-wrapper">
            <section class="pem-pandoc-docx"></section><section class="pem-pandoc-docx"></section>
        </div>`;
        // The pages are in the document for a while before the preview can cut them.
        await new Promise(resolve => setTimeout(resolve));
    }
};
jest.mock('docx-preview', () => ({ renderAsync: (...args: [ArrayBuffer, HTMLElement]) => mockDocx.renderAsync(...args) }));

const ODT_ARTIFACT: PandocPreviewArtifact = {
    rendererId: 'odt-webodf',
    filePath: '/tmp/preview.odt',
    addonInstallPath: '/addons/webodf-0.5.9',
    addonVersion: '0.5.9'
};

describe('ObsidianPandocPreviewRendererPort', () => {
    beforeEach(() => {
        answerOdtFrames({ type: 'ready', pageCount: 3 });
    });

    it('shows text as scrollable content', async () => {
        const { container, port } = createPort({ readText: async () => '# Heading\n\nBody' });

        await port.render({ rendererId: 'text', filePath: '/tmp/preview.md' });

        expect(container.querySelector('.pem-pandoc-flow-preview')).not.toBeNull();
        expect(container.querySelector('.pem-pandoc-paged-preview')).toBeNull();
        expect(container.querySelector('.pem-pandoc-preview-text')?.textContent).toBe('# Heading\n\nBody');
    });

    it('shows HTML in a frame which cannot run scripts', async () => {
        const { container, port } = createPort({ readText: async () => '<h1>Rendered HTML</h1>' });

        await port.render({ rendererId: 'html', filePath: '/tmp/preview.html' });

        const frame = container.querySelector<HTMLIFrameElement>('iframe.pem-pandoc-flow-preview-frame');
        expect(frame?.srcdoc).toBe('<h1>Rendered HTML</h1>');
        expect(frame?.getAttribute('sandbox')).toBe('');
        expect(container.querySelector('.pem-pandoc-paged-preview')).toBeNull();
        expect(container.querySelector('.pem-pandoc-flow-preview-notice')).toBeNull();
    });

    it('shows the notice of an artifact above the preview', async () => {
        const { container, port } = createPort();

        await port.render({ rendererId: 'html', filePath: '/tmp/preview.html', notice: 'Only a fallback.' });

        const notice = container.querySelector('.pem-pandoc-flow-preview > .pem-pandoc-flow-preview-notice');
        expect(notice?.textContent).toBe('Only a fallback.');
    });

    it('says that a format has no preview', async () => {
        const { container, port } = createPort();

        await port.render({ rendererId: 'unsupported', filePath: '/tmp/preview.bin' });

        expect(container.textContent).toBe(
            'Preview unavailable. Export still works; use an external app to inspect this format.'
        );
    });

    it('replaces the last preview and its controls', async () => {
        const { container, port, toolbar } = createPort();

        await port.render(ODT_ARTIFACT);
        expect(toolbar.left.textContent).toBe('-+');
        expect(toolbar.center.textContent).toBe('Pageof 3');
        await port.render({ rendererId: 'text', filePath: '/tmp/preview.md' });

        expect(container.children).toHaveLength(1);
        expect(container.querySelector('iframe')).toBeNull();
        expect(toolbar.left.textContent).toBe('');
        expect(toolbar.center.textContent).toBe('');
    });

    it('measures the lines of a DOCX file before it scales the page', async () => {
        jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(408);
        jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(1056);
        const { container, port } = createPort();
        const zoom = () => container.querySelector<HTMLElement>('.pem-pandoc-paged-preview')?.style
            .getPropertyValue('--pem-pandoc-preview-zoom');
        const zoomsWhileMeasuring: unknown[] = [];
        const getRect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
            .mockImplementation(function (this: HTMLElement) {
                if (this.tagName === 'SECTION') zoomsWhileMeasuring.push(zoom());
                return { width: 816, height: 1056, top: 0, left: 0 } as DOMRect;
            });

        await port.render({ rendererId: 'docx', filePath: '/tmp/preview.docx' });
        getRect.mockRestore();

        expect(zoomsWhileMeasuring).toEqual(['', '']);
        expect(zoom()).toBe('0.5000');
        jest.restoreAllMocks();
    });

    it('frees an EPUB book when another file is shown and when the preview ends', async () => {
        const { port } = createPort();
        const render = () => port.render({ rendererId: 'epub', filePath: '/tmp/preview.epub' });

        await render();
        expect(mockEpubBook.destroy).toHaveBeenCalledTimes(0);
        await render();
        expect(mockEpubBook.destroy).toHaveBeenCalledTimes(1);
        port.dispose();
        expect(mockEpubBook.destroy).toHaveBeenCalledTimes(2);
        // With a size in percent epub.js would listen to the resizing of the window.
        expect(mockEpubBook.renderTo).toHaveBeenLastCalledWith(
            expect.anything(),
            { width: 816, height: 1056, spread: 'none' }
        );
    });

    it('loads WebODF and the ODT file into a sandboxed frame', async () => {
        const readPaths: string[] = [];
        const { container, port } = createPort({
            readText: async path => {
                readPaths.push(path);
                return 'window.odf = { OdfCanvas: function () {} };';
            },
            readBinary: async () => new Uint8Array([1, 2, 3])
        });

        await port.render(ODT_ARTIFACT);

        expect(readPaths).toEqual(['/addons/webodf-0.5.9/webodf.js-0.5.9/webodf.js']);
        const frames = Array.from(container.querySelectorAll('iframe'));
        expect(frames).toHaveLength(1);
        expect(frames[0].getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
        expect(frames[0].classList.contains('pem-pandoc-odt-preview')).toBe(true);
        expect(frames[0].classList.contains('pem-pandoc-scrollable-page')).toBe(true);
        expect(frames[0].parentElement?.classList.contains('pem-pandoc-paged-preview-stage')).toBe(true);
        expect(frames[0].srcdoc).toContain('AQID');
        expect(frames[0].srcdoc).toContain('file:///addons/webodf-0.5.9/webodf.js-0.5.9/webodf.js');
    });

    it('hears an ODT frame in a pop-out window', async () => {
        const { container, port, toolbar } = createPort();
        const popOut = document.body.appendChild(document.createElement('iframe'));
        popOut.contentDocument!.body.appendChild(container);

        await port.render(ODT_ARTIFACT);

        expect(toolbar.center.textContent).toBe('Pageof 3');
        popOut.remove();
    });

    it('reports the errors of WebODF', async () => {
        answerOdtFrames({ type: 'error', message: 'WebODF rendered an empty ODT preview.' });
        const { port } = createPort();

        await expect(port.render(ODT_ARTIFACT)).rejects.toThrow('WebODF rendered an empty ODT preview.');
    });
});

function createPort({
    readText = async (_path: string) => '',
    readBinary = async (_path: string) => new Uint8Array()
} = {}) {
    const area = createPreviewArea();
    return { ...area, port: new ObsidianPandocPreviewRendererPort(area, { readText, readBinary }) };
}

/** jsdom does not run frames. This answers like the script in the frame of an ODT preview. */
function answerOdtFrames(answer: object): void {
    let srcdoc = '';
    Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
        configurable: true,
        get: () => srcdoc,
        set(this: HTMLIFrameElement, value: string) {
            srcdoc = value;
            const token = /const token = "([^"]+)"/.exec(value)?.[1];
            const parent = this.ownerDocument.defaultView as Window & typeof globalThis;
            window.setTimeout(() => {
                parent.dispatchEvent(new parent.MessageEvent('message', { data: { token, ...answer } }));
            });
        }
    });
}
