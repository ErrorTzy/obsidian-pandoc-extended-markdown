import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { chunkedHtmlToPage } from '../../../src/pandoc/gui/obsidian/renderers/chunkedHtmlRenderer';
import { epubToHtml } from '../../../src/pandoc/gui/obsidian/renderers/epubDocument';
import { itWithPandoc } from './tools';

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const NOTE = `---
title: A book
author: A. Writer
---

# First chapter {#first}

Text with a footnote.[^1] A formula: $e^{i\\pi} + 1 = 0$. See [the table](#numbers).

![An image](image.png)

## A section

[^1]: The text of the footnote.

# Second chapter {#second}

| Left | Right |
|:-----|------:|
| a    |     1 |

: Numbers {#numbers}

Back to [the first chapter](#first).
`;

describe('the previews of the archives of Pandoc', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'pandoc epub '));
        writeFileSync(join(dir, 'note.md'), NOTE);
        writeFileSync(join(dir, 'image.png'), Buffer.from(PNG_BASE64, 'base64'));
        writeFileSync(join(dir, 'font.woff2'), 'not a real font');
        writeFileSync(join(dir, 'own.css'), 'h2 { letter-spacing: 1px; }');
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    itWithPandoc.each(['epub3', 'epub2'])('shows the text, the image, the table and the formula of %s', format => {
        const page = preview(format, '--mathml', '--toc');

        expect(Array.from(page.querySelectorAll('h1:not(.title):not(#toc-title)'), ({ textContent }) => textContent))
            .toEqual(['First chapter', 'Second chapter']);
        expect(page.querySelector('h2')?.textContent).toBe('A section');
        expect(page.querySelector('img')?.getAttribute('src')).toBe(`data:image/png;base64,${PNG_BASE64}`);
        expect(page.querySelector('table caption')?.textContent).toBe('Numbers');
        expect(Array.from(page.querySelectorAll('td'), ({ textContent }) => textContent)).toEqual(['a', '1']);
        expect(page.querySelector('math mi')?.textContent).toBe('e');
        expect(page.querySelector('.title')?.textContent).toBe('A book');
        expect(page.querySelector('.footnotes, .footnote, [role="doc-footnote"]')?.textContent)
            .toContain('The text of the footnote.');
        // The style sheet of Pandoc, once for all documents.
        expect(Array.from(page.head.querySelectorAll('style')).filter(({ textContent }) => /\bh1\s*\{/.test(textContent ?? '')))
            .toHaveLength(1);
        expect(page.querySelector('link, script')).toBeNull();
    });

    itWithPandoc.each(['epub3', 'epub2'])('lets all links of %s within the book stay in the page', format => {
        const page = preview(format, '--toc');

        const links = Array.from(page.querySelectorAll('a[href]'));
        expect(links.length).toBeGreaterThan(5);
        links.forEach(link => {
            const href = link.getAttribute('href') ?? '';
            expect(href).toMatch(/^#./);
            expect(link.getAttribute('target')).toBe('_self');
            expect(page.getElementById(decodeURIComponent(href.slice(1)))).not.toBeNull();
        });
        const texts = Object.fromEntries(links.map(link => [link.textContent, link.getAttribute('href')]));
        expect(texts['the table']).toBe('#numbers');
        expect(texts['the first chapter']).toBe('#first');
        expect(texts['Second chapter']).toBe('#second');
    });

    itWithPandoc('shows the cover, the fonts and the style sheets of the user', () => {
        const page = preview('epub3', '--epub-cover-image=image.png', '--epub-embed-font=font.woff2', '--css=own.css',
            '--css=fonts.css');

        const cover = page.querySelector('svg image');
        expect(cover?.getAttribute('xlink:href') ?? cover?.getAttribute('href')).toBe(`data:image/png;base64,${PNG_BASE64}`);
        const css = Array.from(page.head.querySelectorAll('style'), ({ textContent }) => textContent).join('\n');
        expect(css).toContain('h2 { letter-spacing: 1px; }');
        expect(css).toContain(`src: url("data:font/woff2;base64,${Buffer.from('not a real font').toString('base64')}")`);
        expect(page.body.firstElementChild?.id).toBe('cover');
    });

    itWithPandoc('shows the pages of chunked HTML, which Pandoc writes as an archive into a file with an extension', () => {
        execFileSync('pandoc', ['note.md', '-t', 'chunkedhtml', '-s', '--toc', '-o', 'note.html'], { cwd: dir, stdio: 'pipe' });
        const html = chunkedHtmlToPage(new Uint8Array(readFileSync(join(dir, 'note.html'))));
        const page = new DOMParser().parseFromString(html, 'text/html');

        expect(Array.from(page.querySelectorAll('h1:not(.title)'), ({ textContent }) => textContent))
            .toEqual(['First chapter', 'Second chapter']);
        expect(page.querySelector('img')?.getAttribute('src')).toBe(`data:image/png;base64,${PNG_BASE64}`);
        const links = Array.from(page.querySelectorAll('a[href]'));
        expect(links.length).toBeGreaterThan(5);
        links.forEach(link => {
            expect(link.getAttribute('target')).toBe('_self');
            expect(page.getElementById(decodeURIComponent(link.getAttribute('href')!.slice(1)))).not.toBeNull();
        });
        expect(page.head.querySelectorAll('style')).toHaveLength(1);
    });

    function preview(format: string, ...options: string[]): Document {
        writeFileSync(join(dir, 'fonts.css'), '@font-face { font-family: Own; src: url(../fonts/font.woff2); }');
        execFileSync('pandoc', ['note.md', '-t', format, '-o', 'note.epub', ...options], { cwd: dir, stdio: 'pipe' });

        return new DOMParser().parseFromString(epubToHtml(new Uint8Array(readFileSync(join(dir, 'note.epub')))), 'text/html');
    }
});
