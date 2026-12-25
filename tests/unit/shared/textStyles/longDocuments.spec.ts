import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { findInlineSpans, findRenderedStyledSpans } from '../../../../src/shared/textStyles/inlineSpans';
import { getRenderedTexts } from '../../../../src/shared/textStyles/renderedText';
import { styleRenderedContent } from '../../../../src/shared/textStyles/renderedTextStyles';
import { TEXT_STYLES } from '../../../../src/shared/textStyles/textStyles';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';
import { findSpans } from '../../../fixtures/textStyles';

const SPAN = '[x]{.underline}';
/** Far more than linear work needs, but far less than quadratic work takes. */
const TIME_LIMIT_MS = 1000;

function measure<Result>(run: () => Result): { result: Result; duration: number } {
    const start = performance.now();
    const result = run();
    return { result, duration: performance.now() - start };
}

const nest = (depth: number, closing: string): string =>
    `${'['.repeat(depth)}a${closing.repeat(depth)}`;

describe('text styles in long paragraphs', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('locates a span on each of many lines', () => {
        const lines = Array.from({ length: 8000 }, (_, index) => `line ${index} ${SPAN} b`);
        const { result, duration } = measure(() => findSpans(lines.join('\n')));

        expect(result).toHaveLength(lines.length);
        expect(duration).toBeLessThan(TIME_LIMIT_MS);
    });

    it('returns more spans than a call can have arguments', () => {
        const lines = Array.from({ length: 130000 }, () => SPAN);

        expect(findSpans(lines.join('\n'))).toHaveLength(lines.length);
    });

    it.each([
        ['text of one line', SPAN, '<u class="pem-underline">x</u>'],
        ['text with formatting across the delimiters', '<em>a [b</em>]{.underline}',
            '<em>a </em><u class="pem-underline"><em>b</em></u>']
    ])('styles %s without a range for each span', (_name, html, expected) => {
        const createRange = jest.spyOn(document, 'createRange');
        const element = document.createElement('p');
        element.innerHTML = `${html} y `.repeat(50);

        styleRenderedContent(element, TEXT_STYLES);

        // The browser updates every range whenever the document changes.
        expect(createRange.mock.calls.length).toBeLessThanOrEqual(1);
        expect(element.innerHTML).toBe(`${expected} y `.repeat(50));
    });
});

describe('text styles in corrupted text', () => {
    it.each([
        ['brackets', nest(20000, ']')],
        ['styled text', nest(20000, ']{.underline}')],
        ['links', nest(20000, '](u)')],
        ['notes', `${'^['.repeat(20000)}a${']'.repeat(20000)}`],
        ['unclosed brackets', '['.repeat(40000)],
        ['unclosed links', '[a](b '.repeat(8000)],
        ['links which close at the end', `${'[a](b '.repeat(8000)})`]
    ])('still reads the text after many nested %s', (_name, text) => {
        const markdown = `${text} ${SPAN}`;
        const { result, duration } = measure(() => ({
            spans: findInlineSpans(markdown, TEXT_STYLES),
            rendered: getRenderedTexts(markdown),
            styled: findRenderedStyledSpans(markdown, TEXT_STYLES)
        }));

        const last = result.spans[result.spans.length - 1];
        expect(markdown.slice(last.from, last.to)).toBe(SPAN);
        expect(result.rendered[0].text.endsWith(` ${SPAN}`)).toBe(true);
        expect(result.styled[result.styled.length - 1].to).toBe(markdown.length);
        expect(duration).toBeLessThan(TIME_LIMIT_MS);
    });

    it.each([
        ['brackets', '['],
        ['links', '[a](b ']
    ])('reads a table caption with many unclosed %s', (_name, text) => {
        const lines = ['| a |', '|---|', '| b |', '', `: ${text.repeat(8000)} {.x}`, ''];
        const { result, duration } = measure(() => parseTableDocument(lines, ALL_TABLE_OPTIONS));

        expect(result.tables[0].table.caption?.attributes.classes).toEqual(['x']);
        expect(duration).toBeLessThan(TIME_LIMIT_MS);
    });
});
