import { describe, expect, it } from '@jest/globals';
import { parseAsync, renderDocument } from 'docx-preview';
import { strToU8, zipSync } from 'fflate';

import { DOCX_PREVIEW_OPTIONS } from '../../../src/pandoc/gui/obsidian/renderers/docxRenderer';
import { removeMarkupFromSymbols, removeUnsafeLinks } from '../../../src/pandoc/gui/obsidian/renderers/docxSafety';

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships';
/** What a raw block of a note can put into the file: docx-preview writes the code of a symbol as HTML. */
const MARKUP = '41;&lt;img class=&quot;pem-marker&quot; src=&quot;x&quot;&gt;';

describe('what a DOCX file can put into its preview', () => {
    it('shows a symbol whose code is markup as a character which is not known', async () => {
        const container = await render([
            symbol(MARKUP),
            `<w:tbl><w:tr><w:tc><w:p><w:hyperlink>${symbol(MARKUP)}</w:hyperlink></w:p></w:tc></w:tr></w:tbl>`
        ], { footer: symbol(MARKUP), footnote: symbol(MARKUP) });

        expect(container.querySelector('img')).toBeNull();
        expect(container.innerHTML).not.toContain('pem-marker');
        expect(container.textContent?.match(/\uFFFD/g)).toHaveLength(4);
    });

    it('keeps the symbols which are a character', async () => {
        const container = await render([symbol('F0FC'), symbol('263a')]);

        expect(container.textContent).toContain('\uF0FC\u263A');
    });

    it.each([
        ['javascript:void(0)', null],
        [' JavaScript:void(0)', null],
        ['java\tscript:void(0)', null],
        ['data:text/html,x', null],
        ['file:///etc/passwd', null],
        ['obsidian://open?vault=x', null],
        ['app://obsidian.md/index.html', null],
        ['#bookmark', null],
        ['note.md', null],
        ['', null],
        ['https://example.com/a?b#c', 'https://example.com/a?b#c'],
        ['HTTP://example.com', 'HTTP://example.com'],
        ['mailto:someone@example.com', 'mailto:someone@example.com']
    ])('lets a link lead to %j only if this is a web or mail address', (target, kept) => {
        const container = document.createElement('div');
        const link = container.appendChild(document.createElement('a'));
        link.setAttribute('href', target);
        link.textContent = 'Text';

        removeUnsafeLinks(container);

        expect(link.getAttribute('href')).toBe(kept);
        expect(link.textContent).toBe('Text');
    });
});

function symbol(code: string): string {
    return `<w:r><w:sym w:font="Wingdings" w:char="${code}"/></w:r>`;
}

/** Renders a DOCX file with these runs as docx-preview itself does, into an element of this document. */
async function render(runs: string[], parts: { footer?: string; footnote?: string } = {}): Promise<HTMLElement> {
    const footnote = parts.footnote ? '<w:r><w:footnoteReference w:id="2"/></w:r>' : '';
    const footer = parts.footer ? '<w:footerReference w:type="default" r:id="rIdFooter"/>' : '';
    const paragraphs = runs.map(run => run.startsWith('<w:tbl') ? run : `<w:p>${run}</w:p>`).join('');
    const files: Record<string, string> = {
        '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/></Types>',
        '_rels/.rels': `<Relationships xmlns="${PACKAGE}"><Relationship Id="rId1" ` +
            `Type="${RELATIONSHIPS}/officeDocument" Target="word/document.xml"/></Relationships>`,
        'word/_rels/document.xml.rels': `<Relationships xmlns="${PACKAGE}">` +
            `<Relationship Id="rIdFooter" Type="${RELATIONSHIPS}/footer" Target="footer1.xml"/>` +
            `<Relationship Id="rIdNotes" Type="${RELATIONSHIPS}/footnotes" Target="footnotes.xml"/></Relationships>`,
        'word/document.xml': `<w:document xmlns:w="${WORD}" xmlns:r="${RELATIONSHIPS}"><w:body>${paragraphs}` +
            `<w:p>${footnote}</w:p><w:sectPr>${footer}<w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`,
        'word/footer1.xml': `<w:ftr xmlns:w="${WORD}"><w:p>${parts.footer ?? ''}</w:p></w:ftr>`,
        'word/footnotes.xml': `<w:footnotes xmlns:w="${WORD}"><w:footnote w:id="2"><w:p>${parts.footnote ?? ''}</w:p>` +
            '</w:footnote></w:footnotes>'
    };
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));
    const container = document.createElement('div');

    const parsed: unknown = await parseAsync(zip.buffer, DOCX_PREVIEW_OPTIONS);
    removeMarkupFromSymbols(parsed);
    await renderDocument(parsed, container, undefined, DOCX_PREVIEW_OPTIONS);
    return container;
}
