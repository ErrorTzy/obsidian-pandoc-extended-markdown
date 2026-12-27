import { describe, expect, it } from '@jest/globals';
import { strToU8, zipSync } from 'fflate';

import { chunkedHtmlToPage } from '../../../src/pandoc/gui/obsidian/renderers/chunkedHtmlRenderer';

const PAGE_STYLE = '<style>p { margin: 0; }</style><link rel="stylesheet" href="https://example.com/katex.css" />';
const SITEMAP = JSON.stringify({
    section: { path: 'index.html' },
    subsections: [
        { section: { path: '1-first.html#first' }, subsections: [{ section: { path: '1-first.html#deeper' }, subsections: [] }] },
        { section: { path: '2-second.html#second' }, subsections: [] }
    ]
});

describe('chunkedHtmlToPage', () => {
    it('shows the pages in the order of the site map, with links between them', () => {
        const page = read({
            '2-second.html': html('<h1 id="second">Second</h1><a href="index.html">Top</a>'),
            'sitemap.json': SITEMAP,
            'index.html': html('<nav><a href="1-first.html#first">First</a><a href="2-second.html">Second</a></nav>'),
            '1-first.html': html('<h1 id="first">First</h1><img src="drawing.svg" /><img src="https://example.com/a.png" />'),
            'drawing.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>'
        });

        expect(Array.from(page.querySelectorAll('h1'), ({ textContent }) => textContent)).toEqual(['First', 'Second']);
        const links = Array.from(page.querySelectorAll('a'), link => link.getAttribute('href'));
        expect(links).toEqual(['#first', `#${page.body.children[2].id}`, `#${page.body.children[0].id}`]);
        const [drawing, remote] = Array.from(page.querySelectorAll('img'), image => image.getAttribute('src'));
        expect(drawing).toMatch(/^data:image\/svg\+xml;base64,/);
        expect(remote).toBe('https://example.com/a.png');
    });

    it('lets the pages load what they link to, as the preview of an HTML file does', () => {
        const page = read({
            'sitemap.json': SITEMAP,
            'index.html': html('<p>Index</p>'),
            '1-first.html': html('<p>First</p>'),
            '2-second.html': html('<p>Second</p>')
        });

        expect(page.querySelector('meta[http-equiv]')).toBeNull();
        expect(page.head.querySelectorAll('style')).toHaveLength(1);
        expect(Array.from(page.head.querySelectorAll('link'), link => link.getAttribute('href')))
            .toEqual(['https://example.com/katex.css']);
        expect(page.body.querySelector('style, link')).toBeNull();
        expect(page.querySelector('script')).toBeNull();
    });

    it('shows all pages of an archive without a site map', () => {
        const page = read({ 'b.html': html('<p>B</p>'), 'index.html': html('<p>Index</p>'), 'a.html': html('<p>A</p>') });

        expect(Array.from(page.querySelectorAll('p'), ({ textContent }) => textContent)).toEqual(['Index', 'A', 'B']);
    });

    it('says that a file has no pages', () => {
        expect(() => chunkedHtmlToPage(zipSync({ 'a.txt': strToU8('a') }))).toThrow('The file has no HTML pages.');
        expect(() => chunkedHtmlToPage(new Uint8Array([1]))).toThrow('The file is not an archive of HTML pages.');
    });
});

function read(files: Record<string, string>): Document {
    const archive = zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));

    return new DOMParser().parseFromString(chunkedHtmlToPage(archive), 'text/html');
}

function html(body: string): string {
    return `<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="en"><head><meta charset="utf-8" />` +
        `<title>Page</title>${PAGE_STYLE}<script>1</script></head><body>${body}</body></html>`;
}
