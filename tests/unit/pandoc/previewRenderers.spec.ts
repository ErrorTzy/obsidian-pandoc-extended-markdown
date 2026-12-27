import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { strToU8, zipSync } from 'fflate';

import type { PandocPreviewArtifact } from '../../../src/pandoc/core/preview/types';
import { ObsidianPandocPreviewRendererPort } from '../../../src/pandoc/gui/obsidian/renderers/rendererPort';
import { createPreviewArea } from './guiFixture';

/** Instead of docx-preview: two sections, of which the first is as high as `sectionHeight`. */
const mockDocx = {
    sectionHeight: 1056,
    onMeasure: () => undefined as void,
    parseAsync: jest.fn(async (_data: ArrayBuffer, _options: object) => ({ parts: [] })),
    renderDocument: jest.fn(async (_parsed: object, body: HTMLElement, _styles: undefined, _options: object) => {
        body.innerHTML = `<style>p { color: red; }</style>
            <section class="pem-pandoc-docx" style="width: 612pt; min-height: 792pt; padding: 72pt">
                <a href="javascript:void(0)">Script</a><a href="https://example.com/">Web</a>
            </section>
            <section class="pem-pandoc-docx" style="width: 612pt; min-height: 792pt; padding: 72pt"></section>`;
        const [first, second] = Array.from(body.querySelectorAll<HTMLElement>('section'));
        // jsdom does not lay out text.
        (body.ownerDocument.defaultView as typeof globalThis).Range.prototype.getClientRects = () => [] as never;
        Object.defineProperty(first, 'scrollHeight', { value: mockDocx.sectionHeight });
        first.getBoundingClientRect = () => {
            mockDocx.onMeasure();
            return { top: 8, left: 8 } as DOMRect;
        };
        second.getBoundingClientRect = () => ({ top: 8 + mockDocx.sectionHeight, left: 8 }) as DOMRect;
        // The pages are in the document for a while before the preview can cut them.
        await new Promise(resolve => setTimeout(resolve));
    })
};
jest.mock('docx-preview', () => ({
    parseAsync: (...args: [ArrayBuffer, object]) => mockDocx.parseAsync(...args),
    renderDocument: (...args: [object, HTMLElement, undefined, object]) => mockDocx.renderDocument(...args)
}));

const DOCX_ARTIFACT: PandocPreviewArtifact = { rendererId: 'docx', filePath: '/tmp/preview.docx' };
const EPUB = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>'),
    'book.opf': strToU8(
        '<package><manifest><item id="text" href="text.xhtml" media-type="application/xhtml+xml"/></manifest>' +
        '<spine><itemref idref="text"/></spine></package>'
    ),
    'text.xhtml': strToU8(
        '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Book</title></head>' +
        '<body><p>The text of the book</p></body></html>'
    )
});

describe('ObsidianPandocPreviewRendererPort', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        mockDocx.sectionHeight = 1056;
        mockDocx.onMeasure = () => undefined;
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
            'There is no preview for this format. The export works.'
        );
    });

    it('replaces the last preview and its controls', async () => {
        const { container, port, toolbar } = createPort();

        await port.render(DOCX_ARTIFACT);
        expect(toolbar.left.textContent).toBe('-+');
        expect(toolbar.center.textContent).toBe('Pageof 2');
        await port.render({ rendererId: 'text', filePath: '/tmp/preview.md' });

        expect(container.children).toHaveLength(1);
        expect(container.querySelector('.pem-pandoc-paged-preview')).toBeNull();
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
        mockDocx.onMeasure = () => zoomsWhileMeasuring.push(zoom());

        await port.render(DOCX_ARTIFACT);

        expect(zoomsWhileMeasuring.length).toBeGreaterThan(0);
        expect(new Set(zoomsWhileMeasuring)).toEqual(new Set(['']));
        expect(zoom()).toBe('0.5000');
        jest.restoreAllMocks();
    });

    it('shows a DOCX file in a frame which cannot run scripts and does not style the app', async () => {
        const { container, port } = createPort();

        await port.render(DOCX_ARTIFACT);

        const frames = Array.from(container.querySelectorAll('iframe'));
        expect(frames).toHaveLength(1);
        expect(frames[0].getAttribute('sandbox')).toBe('allow-same-origin');
        expect(frames[0].className).toBe('pem-pandoc-docx-frame');
        expect(frames[0].srcdoc).toBe('<!DOCTYPE html>');
        expect(frames[0].parentElement?.className).toBe('pem-pandoc-docx-page-viewport');
        expect(frames[0].parentElement?.parentElement?.className).toBe('pem-pandoc-docx-page-shell');
        expect(frames[0].parentElement?.parentElement?.parentElement?.className).toBe('pem-pandoc-paged-preview-stage');
        expect(mockDocx.renderDocument.mock.lastCall?.[1]).toBe(frames[0].contentDocument?.body);
        expect(frames[0].contentDocument?.querySelectorAll('section.pem-pandoc-docx, style')).toHaveLength(3);
        expect(document.querySelectorAll('section, style, a')).toHaveLength(0);
    });

    it('lets docx-preview show no HTML of the file, and make no URLs which nothing frees', async () => {
        const { port } = createPort({ readBinary: async () => new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4) });

        await port.render(DOCX_ARTIFACT);

        const [data, parseOptions] = mockDocx.parseAsync.mock.lastCall!;
        expect(Array.from(new Uint8Array(data))).toEqual([1, 2, 3]);
        expect(parseOptions).toMatchObject({ renderAltChunks: false, useBase64URL: true, inWrapper: false });
        expect(mockDocx.renderDocument.mock.lastCall?.[3]).toBe(parseOptions);
    });

    it('takes the targets of the links of a DOCX file which do not lead to the web', async () => {
        const { container, port } = createPort();

        await port.render(DOCX_ARTIFACT);

        const links = Array.from(container.querySelector('iframe')!.contentDocument!.querySelectorAll('a'));
        expect(links.map(link => [link.textContent, link.getAttribute('href')])).toEqual([
            ['Script', null],
            ['Web', 'https://example.com/']
        ]);
    });

    it('moves the one document of a DOCX file to the page which is shown', async () => {
        mockDocx.sectionHeight = 2500;
        const { container, port, toolbar } = createPort();
        await port.render(DOCX_ARTIFACT);
        const frame = container.querySelector<HTMLIFrameElement>('iframe')!;
        const shown = () => ({
            page: [frame.parentElement!.parentElement!.style.width, frame.parentElement!.parentElement!.style.height],
            viewport: frame.parentElement!.style.cssText,
            frame: frame.style.transform
        });

        expect(toolbar.center.textContent).toBe('Pageof 4');
        expect(shown()).toEqual({
            page: ['816px', '1056px'],
            viewport: 'left: 96px; top: 96px; width: 624px; height: 864px;',
            frame: 'translate(-104px, -104px)'
        });

        const input = toolbar.center.querySelector('input')!;
        input.value = '3';
        input.dispatchEvent(new Event('change'));
        expect(shown()).toEqual({
            page: ['816px', '1056px'],
            viewport: 'left: 96px; top: 96px; width: 624px; height: 580px;',
            frame: 'translate(-104px, -1832px)'
        });

        input.value = '4';
        input.dispatchEvent(new Event('change'));
        expect(shown().frame).toBe('translate(-104px, -2604px)');
        expect(container.querySelectorAll('iframe')).toHaveLength(1);
        expect(frame.contentDocument?.querySelectorAll('section')).toHaveLength(2);
    });

    it('ends the wait for the frame of a DOCX file when the preview is replaced', async () => {
        const { container, port } = createPort();
        const { addEventListener } = HTMLIFrameElement.prototype;
        // A frame which is taken out of the document does not load.
        const neverLoads = jest.spyOn(HTMLIFrameElement.prototype, 'addEventListener')
            .mockImplementation(function (this: HTMLIFrameElement, type: string, ...rest: unknown[]) {
                if (type !== 'load') Reflect.apply(addEventListener, this, [type, ...rest]);
            });

        const first = port.render(DOCX_ARTIFACT);
        const failed = expect(first).rejects.toThrow('The preview was closed.');
        await new Promise(resolve => setTimeout(resolve));
        await port.render({ rendererId: 'text', filePath: '/tmp/preview.md' });

        await failed;
        expect(container.querySelector('iframe')).toBeNull();
        neverLoads.mockRestore();
    });

    it('shows an EPUB file in a frame which cannot run scripts', async () => {
        const { container, port } = createPort({ readBinary: async () => EPUB });

        await port.render({ rendererId: 'epub', filePath: '/tmp/preview.epub' });

        const frame = container.querySelector<HTMLIFrameElement>('.pem-pandoc-flow-preview iframe');
        expect(frame?.getAttribute('sandbox')).toBe('');
        expect(frame?.srcdoc).toContain('<p>The text of the book</p>');
        expect(container.querySelector('.pem-pandoc-paged-preview')).toBeNull();
    });

    it('shows nothing of a file which is no EPUB file', async () => {
        const { container, port } = createPort({ readBinary: async () => new Uint8Array([1]) });

        await expect(port.render({ rendererId: 'epub', filePath: '/tmp/preview.epub' }))
            .rejects.toThrow('The file is not an EPUB file.');
        expect(container.childElementCount).toBe(0);
    });

    it('shows the notice of an artifact above its pages', async () => {
        const { container, port } = createPort();

        await port.render({ ...DOCX_ARTIFACT, notice: 'LibreOffice can break lines and pages at other places.' });

        const notice = container.querySelector('.pem-pandoc-paged-preview.has-notice > .pem-pandoc-paged-preview-notice');
        expect(notice?.textContent).toBe('LibreOffice can break lines and pages at other places.');
        expect(notice?.nextElementSibling?.classList.contains('pem-pandoc-paged-preview-viewport-shell')).toBe(true);

        await port.render(DOCX_ARTIFACT);
        expect(container.querySelector('.pem-pandoc-paged-preview-notice')).toBeNull();
        expect(container.querySelector('.pem-pandoc-paged-preview.has-notice')).toBeNull();
    });
});

function createPort({
    readText = async (_path: string) => '',
    readBinary = async (_path: string) => new Uint8Array([1, 2, 3])
} = {}) {
    const area = createPreviewArea();
    // Only then have frames a document.
    document.body.appendChild(area.container);
    return { ...area, port: new ObsidianPandocPreviewRendererPort(area, { readText, readBinary }) };
}
