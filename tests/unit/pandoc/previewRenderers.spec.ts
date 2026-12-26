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
    webOdfPath: '/addons/webodf.js'
};

/** Instead of WebODF: shows a text which is as high as three pages for the file of `createPort`. */
const FAKE_WEBODF = `
    Range.prototype.getClientRects = () => [];
    window.runtime = { readFile: (path, encoding, callback) => callback(new Error('No file ' + path)) };
    window.odf = {
        OdfContainer: { DONE: 2, INVALID: 3 },
        OdfCanvas: function (element) {
            let onStateChange;
            this.addListener = (name, listener) => { onStateChange = listener; };
            this.load = url => runtime.readFile(url, 'binary', (error, data) => {
                if (error || String(data) !== '1,2,3') {
                    onStateChange({ state: 3 });
                    return;
                }
                const office = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
                const paragraph = document.createElement('p');
                paragraph.textContent = 'Text';
                paragraph.getBoundingClientRect = () => ({ top: 0, bottom: 2900, width: 1, height: 2900 });
                element.append(document.createElementNS(office, 'office:text'));
                element.firstChild.append(paragraph);
                element.getBoundingClientRect = () => ({ top: 0, bottom: 1, width: 1, height: 1 });
                Object.defineProperty(element, 'scrollHeight', { value: 3000 });
                onStateChange({ state: 2 });
            });
        }
    };`;

describe('ObsidianPandocPreviewRendererPort', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        runOdtFrames();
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

        await port.render({ rendererId: 'html', filePath: '/tmp/preview.html', css: 'h1 { color: red; }' });
        const styled = container.querySelector<HTMLIFrameElement>('iframe.pem-pandoc-flow-preview-frame');
        expect(styled?.srcdoc).toBe('<h1>Rendered HTML</h1>\n<style>h1 { color: red; }</style>');
        expect(styled?.getAttribute('sandbox')).toBe('');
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
        const { container, port } = createPort({
            readText: async path => `${FAKE_WEBODF} // source of ${path}`
        });

        await port.render(ODT_ARTIFACT);

        const frames = Array.from(container.querySelectorAll('iframe'));
        expect(frames).toHaveLength(1);
        expect(frames[0].getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
        expect(frames[0].classList.contains('pem-pandoc-odt-preview')).toBe(true);
        expect(frames[0].classList.contains('pem-pandoc-scrollable-page')).toBe(true);
        expect(frames[0].parentElement?.classList.contains('pem-pandoc-paged-preview-stage')).toBe(true);
        expect(frames[0].srcdoc).toContain('AQID');
        expect(frames[0].srcdoc).toContain('source of /addons/webodf.js\\n//# sourceURL=file:///addons/webodf.js');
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
        const { port } = createPort({ readBinary: async () => new Uint8Array() });

        await expect(port.render(ODT_ARTIFACT)).rejects.toThrow('WebODF could not load the generated ODT preview.');
    });

    it('reports a file which is not WebODF', async () => {
        const { port } = createPort({ readText: async () => '' });

        await expect(port.render(ODT_ARTIFACT)).rejects.toThrow('WebODF add-on did not expose OdfCanvas.');
    });

    it('shows one page of an ODT file at a time', async () => {
        const { container, port, toolbar } = createPort();
        await port.render(ODT_ARTIFACT);
        const shownPages = () => Array.from(
            container.querySelector('iframe')!.contentDocument!.querySelectorAll<HTMLElement>('.odf-page-shell')
        ).map(page => !page.hidden);

        expect(shownPages()).toEqual([true, false, false]);
        const input = toolbar.center.querySelector('input')!;
        input.value = '3';
        input.dispatchEvent(new Event('change'));
        expect(shownPages()).toEqual([false, false, true]);
    });
});

function createPort({
    readText = async (_path: string) => FAKE_WEBODF,
    readBinary = async (_path: string) => new Uint8Array([1, 2, 3])
} = {}) {
    const area = createPreviewArea();
    // Only then have frames a document.
    document.body.appendChild(area.container);
    return { ...area, port: new ObsidianPandocPreviewRendererPort(area, { readText, readBinary }) };
}

/** jsdom has no `srcdoc`. This writes it into the frame, and so runs its script. */
function runOdtFrames(): void {
    let srcdoc = '';
    Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
        configurable: true,
        get: () => srcdoc,
        set(this: HTMLIFrameElement, value: string) {
            srcdoc = value;
            if (!this.getAttribute('sandbox')?.includes('allow-scripts')) return;
            const frameDocument = this.contentDocument!;
            frameDocument.open();
            frameDocument.write(value);
            frameDocument.close();
        }
    });
}
