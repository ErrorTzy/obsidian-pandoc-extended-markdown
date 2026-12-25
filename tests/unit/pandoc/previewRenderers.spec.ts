import { describe, expect, it, jest } from '@jest/globals';

import type { PandocPreviewArtifact } from '../../../src/pandoc/core';
import { ObsidianPandocPreviewRendererPort } from '../../../src/pandoc/gui/obsidian/renderers/rendererPort';

const mockEpubBook = {
    ready: Promise.resolve(),
    locations: {
        cfiFromLocation: () => undefined,
        generate: async () => undefined,
        length: () => 4
    },
    renderTo: jest.fn(() => ({ display: async () => undefined })),
    destroy: jest.fn()
};
jest.mock('epubjs', () => ({ __esModule: true, default: () => mockEpubBook }));

const ODT_ARTIFACT: PandocPreviewArtifact = {
    rendererId: 'odt-webodf',
    filePath: '/tmp/preview.odt',
    addonInstallPath: '/addons/webodf-0.5.9',
    addonVersion: '0.5.9'
};

describe('ObsidianPandocPreviewRendererPort', () => {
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

    it('replaces the last preview', async () => {
        const { container, port } = createPort();

        await port.render({ rendererId: 'html', filePath: '/tmp/preview.html' });
        await port.render({ rendererId: 'text', filePath: '/tmp/preview.md' });

        expect(container.children).toHaveLength(1);
        expect(container.querySelector('iframe')).toBeNull();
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
        expect(frames[0].dataset.pemOdtReady).toBe('true');
        expect(frames[0].dataset.pemOdtText).toBe('Rendered ODT');
        expect(frames[0].dataset.pemOdtImageCount).toBe('1');
        expect(frames[0].dataset.pemOdtPageCount).toBe('3');
    });

    it('reports the errors of WebODF', async () => {
        const { container, port } = createPort();
        container.dataset.pemFrameError = 'WebODF rendered an empty ODT preview.';

        await expect(port.render(ODT_ARTIFACT)).rejects.toThrow('WebODF rendered an empty ODT preview.');
    });
});

function createPort({
    readText = async (_path: string) => '',
    readBinary = async (_path: string) => new Uint8Array()
} = {}) {
    const container = withObsidianDomHelpers(document.createElement('div'));
    return { container, port: new ObsidianPandocPreviewRendererPort(container, { readText, readBinary }) };
}

function withObsidianDomHelpers(element: HTMLElement): HTMLElement {
    const helper = element as HTMLElement & {
        empty(): void;
        addClass(cls: string): void;
        createDiv(options?: { cls?: string }): HTMLElement;
        createEl(
            tag: string,
            options?: { cls?: string; text?: string; attr?: Record<string, string> }
        ): HTMLElement;
    };
    helper.empty = () => {
        element.replaceChildren();
    };
    helper.addClass = cls => {
        element.classList.add(cls);
    };
    helper.createDiv = options => {
        const div = withObsidianDomHelpers(document.createElement('div'));
        if (options?.cls) div.className = options.cls;
        element.appendChild(div);
        return div;
    };
    helper.createEl = (tag, options) => {
        const child = withObsidianDomHelpers(document.createElement(tag));
        (child as HTMLElement & { setText(text: string): void }).setText = text => {
            child.textContent = text;
        };
        Object.entries(options?.attr ?? {}).forEach(([name, value]) => child.setAttribute(name, value));
        if (options?.cls) child.className = options.cls;
        if (options?.text) child.textContent = options.text;
        if (tag === 'iframe') installReadyIframe(child as HTMLIFrameElement, element);
        element.appendChild(child);
        return child;
    };

    return helper;
}

function installReadyIframe(frame: HTMLIFrameElement, container: HTMLElement): void {
    let srcdoc = '';
    Object.defineProperty(frame, 'srcdoc', {
        get: () => srcdoc,
        set: value => {
            srcdoc = value;
            const token = value.match(/const token = "([^"]+)"/)?.[1];
            if (!token) return;
            const error = container.closest<HTMLElement>('[data-pem-frame-error]')?.dataset.pemFrameError;
            window.setTimeout(() => {
                window.dispatchEvent(new MessageEvent('message', {
                    data: error ? {
                        token,
                        type: 'error',
                        message: error
                    } : {
                        token,
                        type: 'ready',
                        text: 'Rendered ODT',
                        imageCount: 1,
                        pageCount: 3
                    }
                }));
            }, 0);
        }
    });
}
