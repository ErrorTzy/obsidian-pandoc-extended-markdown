import { describe, expect, it } from '@jest/globals';
import { strToU8, zipSync } from 'fflate';

import { epubToHtml } from '../../../src/pandoc/gui/obsidian/renderers/epubDocument';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const PNG_URL = 'data:image/png;base64,iVBORw==';
const STYLE_LINK = '<link rel="stylesheet" type="text/css" href="../styles/book.css" />';

describe('epubToHtml', () => {
    it('shows the documents of the spine in their order, and no other', () => {
        const page = read(createEpub({
            'EPUB/text/ch2.xhtml': chapter('<p>Second</p>', { body: ' class="back" epub:type="backmatter"' }),
            'EPUB/text/ch1.xhtml': chapter('<p>First</p>', { html: ' lang="de" dir="rtl"' }),
            'EPUB/text/unused.xhtml': chapter('<p>Unused</p>')
        }, ['text/ch1.xhtml', 'text/ch2.xhtml']));

        const documents = Array.from(page.body.children);
        expect(documents.map(({ textContent }) => textContent?.trim())).toEqual(['First', 'Second']);
        expect(documents.map(({ tagName }) => tagName)).toEqual(['DIV', 'DIV']);
        // What a style sheet can select of the `html` and `body` elements of a document.
        expect(documents[0].getAttribute('lang')).toBe('de');
        expect(documents[0].getAttribute('dir')).toBe('rtl');
        expect(documents[1].className).toBe('back');
        expect(documents[1].getAttribute('epub:type')).toBe('backmatter');
    });

    it('puts the style sheets of the documents into the page, each once', () => {
        const files = {
            'EPUB/styles/book.css': 'p { color: red; }',
            'EPUB/text/ch1.xhtml': chapter('<p>First</p>', { head: `<style>h1 &gt; a { top: 0; }</style>${STYLE_LINK}` }),
            'EPUB/text/ch2.xhtml': chapter('<style>p { margin: 0; }</style>', { head: STYLE_LINK })
        };
        const page = read(createEpub(files, ['text/ch1.xhtml', 'text/ch2.xhtml']));

        const sheets = Array.from(page.head.querySelectorAll('style'), ({ textContent }) => textContent);
        expect(sheets).toEqual(['h1 > a { top: 0; }', 'p { color: red; }']);
        expect(page.body.querySelector('style')?.textContent).toBe('p { margin: 0; }');
        // Obsidian allows no style sheets from `data:` addresses, and a frame has the rules of its page.
        expect(page.querySelector('link')).toBeNull();
    });

    it('keeps the text of a style sheet inside its element', () => {
        const page = read(createEpub({
            'EPUB/styles/book.css': 'p::after { content: "</style><p id=\'out\'>x</p>"; }',
            'EPUB/text/ch1.xhtml': chapter('<p>First</p>', { head: `<style>h1::after { content: "&lt;/STYLE&gt;&lt;h6&gt;x&lt;/h6&gt;"; }</style>${STYLE_LINK}` })
        }));

        expect(page.querySelector('#out, h6')).toBeNull();
        expect(Array.from(page.head.querySelectorAll('style'), ({ textContent }) => textContent)).toEqual([
            'h1::after { content: "<\\/STYLE><h6>x<\\/h6>"; }',
            'p::after { content: "<\\/style><p id=\'out\'>x<\\/p>"; }'
        ]);
    });

    it('keeps for which media a style sheet is', () => {
        const link = '<link rel="stylesheet" href="../styles/book.css" media="print" />' +
            '<link rel="alternate stylesheet" href="../styles/night.css" />';
        const page = read(createEpub({
            'EPUB/styles/book.css': 'p { color: red; }',
            'EPUB/styles/night.css': 'p { color: white; }',
            'EPUB/text/ch1.xhtml': chapter('<p>First</p>', { head: link })
        }));

        const sheets = Array.from(page.head.querySelectorAll('style'));
        expect(sheets.map(sheet => [sheet.media, sheet.textContent])).toEqual([['print', 'p { color: red; }']]);
    });

    it('puts images into the page, also those of SVG and of names with special characters', () => {
        const body = '<img src="../media/a%20b%23.png" srcset="../media/large.png 2x" alt="A" />' +
            '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
            '<image xlink:href="../media/cover.png" /><image href="../media/cover.png#part" /></svg>' +
            '<video src="../media/missing.mp4" poster="../media/cover.png"></video>' +
            '<img src="https://example.com/remote.png" />';
        const page = read(createEpub({
            'EPUB/media/a b#.png': PNG,
            'EPUB/media/cover.png': PNG,
            'EPUB/text/ch1.xhtml': chapter(body)
        }));

        const [local, remote] = Array.from(page.querySelectorAll('img'));
        expect(local.getAttribute('src')).toBe(PNG_URL);
        expect(local.hasAttribute('srcset')).toBe(false);
        expect(remote.getAttribute('src')).toBe('https://example.com/remote.png');
        const images = Array.from(page.querySelectorAll('image'));
        expect(images[0].getAttribute('xlink:href')).toBe(PNG_URL);
        expect(images[1].getAttribute('href')).toBe(`${PNG_URL}#part`);
        expect(page.querySelector('video')?.getAttribute('poster')).toBe(PNG_URL);
        expect(page.querySelector('video')?.getAttribute('src')).toBe('../media/missing.mp4');
    });

    it('takes the type of a file from the manifest', () => {
        const page = read(createEpub({
            'EPUB/media/drawing': '<svg xmlns="http://www.w3.org/2000/svg"/>',
            'EPUB/text/ch1.xhtml': chapter('<img src="../media/drawing" />')
        }, ['text/ch1.xhtml'], { 'media/drawing': 'image/svg+xml' }));

        expect(page.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it('puts the fonts, images and imports of a style sheet into the page', () => {
        const css = [
            '@import "more/extra.css";',
            "@import url('more/print.css') print and (color);",
            '@import url(https://example.com/remote.css) screen;',
            '@font-face { font-family: Book; src: url(../fonts/book.woff2) format("woff2"); }',
            'body { background: url( "../media/cover.png" ), url(\'missing.png\'); }'
        ].join('\n');
        const page = read(createEpub({
            'EPUB/fonts/book.woff2': new Uint8Array([1, 2, 3]),
            'EPUB/media/cover.png': PNG,
            'EPUB/styles/book.css': css,
            // It imports the style sheet which imports it.
            'EPUB/styles/more/extra.css': '@import "../book.css";h1 { background: url(../../media/cover.png); }',
            'EPUB/styles/more/print.css': 'h2 { color: black; }',
            'EPUB/text/ch1.xhtml': chapter(
                '<p style="background: url(../media/cover.png)">First</p>',
                { head: `${STYLE_LINK}<style>h2 { background: url("../media/cover.png"); }</style>` }
            )
        }));

        const [linked, inline] = Array.from(page.head.querySelectorAll('style'), ({ textContent }) => textContent);
        expect(linked).toBe([
            `h1 { background: url("${PNG_URL}"); }`,
            '@media print and (color) {\nh2 { color: black; }\n}',
            '@import url(https://example.com/remote.css) screen;',
            '@font-face { font-family: Book; src: url("data:font/woff2;base64,AQID") format("woff2"); }',
            `body { background: url("${PNG_URL}"), url('missing.png'); }`
        ].join('\n'));
        expect(inline).toBe(`h2 { background: url("${PNG_URL}"); }`);
        expect(page.querySelector('p')?.getAttribute('style')).toBe(`background: url("${PNG_URL}")`);
    });

    it('makes links to other documents of the book links within the page', () => {
        const page = read(createEpub({
            'EPUB/nav.xhtml': chapter(
                '<a href="text/ch1.xhtml#first">One</a><a href="text/ch2.xhtml">Two</a><a href="#toc">Contents</a>'
            ),
            'EPUB/text/ch1.xhtml': chapter(
                '<h1 id="first">First</h1><a href="ch2.xhtml#second">Next</a>' +
                '<a href="https://example.com/#top">Web</a><a href="../styles/book.css">File</a><a>None</a>',
                { body: ' id="start"' }
            ),
            'EPUB/text/ch2.xhtml': chapter('<h1 id="second">Second</h1><a href="ch1.xhtml">Back</a>'),
            'EPUB/styles/book.css': ''
        }, ['nav.xhtml', 'text/ch1.xhtml', 'text/ch2.xhtml']));

        const links = Object.fromEntries(Array.from(
            page.querySelectorAll('a'),
            link => [link.textContent, [link.getAttribute('href'), link.getAttribute('target')]]
        ));
        expect(links).toEqual({
            One: ['#first', '_self'],
            Two: [`#${page.body.children[2].id}`, '_self'],
            Contents: ['#toc', '_self'],
            Next: ['#second', '_self'],
            Back: ['#start', '_self'],
            // These would open a window, which the frame of the preview does not allow.
            Web: ['https://example.com/#top', null],
            File: ['../styles/book.css', null],
            None: [null, null]
        });
        expect(page.body.children[2].id).not.toBe('');
        expect(page.head.querySelector('base')?.getAttribute('target')).toBe('_blank');
        // Else `#chapter` would mean the page of Obsidian, which is the address of a page in `srcdoc`.
        expect(page.head.querySelector('base')?.getAttribute('href')).toBe('about:srcdoc');
    });

    it('can neither run scripts nor load anything but its own files', () => {
        const page = read(createEpub({
            'EPUB/text/ch1.xhtml': chapter(
                '<script>alert(1)</script><meta http-equiv="refresh" content="0; url=https://example.com" /><p>Text</p>',
                { head: '<base href="https://example.com/" /><script src="x.js"></script><link rel="icon" href="x.ico" />' }
            )
        }));

        expect(page.querySelector('script')).toBeNull();
        expect(page.querySelectorAll('base')).toHaveLength(1);
        expect(page.querySelector('link')).toBeNull();
        const metas = Array.from(page.querySelectorAll('meta'));
        expect(metas).toHaveLength(1);
        expect(page.head.firstElementChild).toBe(metas[0]);
        expect(metas[0].getAttribute('http-equiv')).toBe('Content-Security-Policy');
        expect(metas[0].getAttribute('content')).toBe(
            "default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline'"
        );
    });

    it('writes HTML which a browser reads as the same elements', () => {
        const body = '<p id="empty"></p><div><br /></div>' +
            '<math xmlns="http://www.w3.org/1998/Math/MathML"><mspace width="1em"></mspace><mi>x</mi></math>' +
            '<p>1 &lt; 2 &amp; 3 &gt; 2</p>';
        const html = epubToHtml(createEpub({ 'EPUB/text/ch1.xhtml': chapter(body) }));

        expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
        const page = new DOMParser().parseFromString(html, 'text/html');
        expect(page.querySelector('#empty')?.nextElementSibling?.tagName).toBe('DIV');
        expect(page.querySelector('math')?.namespaceURI).toBe('http://www.w3.org/1998/Math/MathML');
        expect(page.querySelector('mi')?.textContent).toBe('x');
        expect(page.querySelector('p:last-of-type')?.textContent).toBe('1 < 2 & 3 > 2');
    });

    it('reads a document which is not XML as HTML', () => {
        const page = read(createEpub({
            'EPUB/text/ch1.xhtml': '<html><body><p>Open<br><img src="../media/cover.png"></body></html>',
            'EPUB/media/cover.png': PNG
        }));

        expect(page.querySelector('p')?.textContent).toBe('Open');
        expect(page.querySelector('img')?.getAttribute('src')).toBe(PNG_URL);
        expect(page.querySelector('parsererror')).toBeNull();
    });

    it.each([
        ['what is no ZIP archive', new Uint8Array([1, 2, 3]), 'The file is not an EPUB file.'],
        ['an archive without a container', zipSync({ 'a.txt': strToU8('a') }), 'The EPUB file does not name its package.'],
        ['a book without documents', createEpub({}, []), 'The EPUB file has no documents.']
    ])('says what is wrong with %s', (_name, data, message) => {
        expect(() => epubToHtml(data)).toThrow(message);
    });
});

function read(data: Uint8Array): Document {
    return new DOMParser().parseFromString(epubToHtml(data), 'text/html');
}

function chapter(body: string, attributes: { html?: string; head?: string; body?: string } = {}): string {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"' +
        `${attributes.html ?? ''}>\n<head><title>Chapter</title>${attributes.head ?? ''}</head>\n` +
        `<body${attributes.body ?? ''}>${body}</body>\n</html>\n`;
}

/** An EPUB file with `files`, whose spine names `spine` relative to the folder `EPUB` of the package. */
function createEpub(
    files: Record<string, string | Uint8Array>,
    spine = ['text/ch1.xhtml'],
    mediaTypes: Record<string, string> = {}
): Uint8Array {
    const hrefs = Object.keys(files).map(path => path.replace(/^EPUB\//, ''));
    const items = hrefs.map((href, index) =>
        `<item id="item${index}" href="${encodeURI(href).replace(/#/g, '%23')}" media-type="${mediaTypes[href] ?? mediaType(href)}" />`);
    const refs = spine.map(href => `<itemref idref="item${hrefs.indexOf(href)}" />`);
    const opf = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="id">' +
        `<manifest>${items.join('')}</manifest><spine>${refs.join('')}</spine></package>`;
    const container = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>' +
        '<rootfile full-path="EPUB/content.opf" media-type="application/oebps-package+xml" /></rootfiles></container>';
    const entries = Object.entries({ ...files, 'META-INF/container.xml': container, 'EPUB/content.opf': opf })
        .map(([path, content]) => [path, typeof content === 'string' ? strToU8(content) : content]);

    return zipSync(Object.fromEntries(entries));
}

function mediaType(href: string): string {
    const types: Record<string, string> = {
        css: 'text/css', png: 'image/png', woff2: 'font/woff2', xhtml: 'application/xhtml+xml'
    };

    return types[href.split('.').pop() ?? ''] ?? 'application/octet-stream';
}
