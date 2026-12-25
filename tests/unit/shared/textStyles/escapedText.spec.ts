import { markEscapedBlocks, startsWithEscapedMarker } from '../../../../src/shared/textStyles/escapedText';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { createTableOptions } from '../../../../src/shared/utils/tableOptions';

const OPTIONS = createTableOptions(createProcessorConfig({}, {}));

function render(html: string): HTMLElement {
    const element = document.createElement('div');
    element.innerHTML = html;
    return element;
}

/** Show the marks of a rendered source as angle quotes. */
function mark(source: string, html: string): string {
    const element = render(html);
    markEscapedBlocks(element, source, OPTIONS);
    return element.innerHTML.replace(/<span class="pem-escaped-text">(.)<\/span>/g, '‹$1›');
}

describe('markEscapedBlocks', () => {
    it.each([
        ['a \\-- b -- c', '<p>a -- b -- c</p>', '<p>a ‹-›- b -- c</p>'],
        ['*a*\\^b^ `\\^`', '<p><em>a</em>^b^ <code>\\^</code></p>', '<p><em>a</em>‹^›b^ <code>\\^</code></p>'],
        // The tildes of deleted text are not shown.
        ['~~a~~ \\~b~', '<p><del>a</del> ~b~</p>', '<p><del>a</del> ‹~›b~</p>'],
        ['[\\-- a](u)', '<p><a class="external-link">-- a</a></p>', '<p><a class="external-link">‹-›- a</a></p>'],
        ['\\--', '<p>--</p>', '<p>‹-›-</p>'],
        ['a \\-- b ^id', '<p>a -- b </p>', '<p>a ‹-›- b </p>'],
        ['> [!note] a \\-- b', '<div class="callout">a -- b</div>', '<div class="callout">a ‹-›- b</div>'],
        ['- [ ] a \\-- b', '<ul><li><input type="checkbox">a -- b</li></ul>',
            '<ul><li><input type="checkbox">a ‹-›- b</li></ul>']
    ])('marks the characters after a backslash in %s', (source, html, expected) => {
        expect(mark(source, html)).toBe(expected);
    });

    it('tells lines with the same words apart', () => {
        expect(mark('a -- b\na \\-- b\n\na -- b\n\na \\-- b',
            '<p>a -- b<br>a -- b</p><p>a -- b</p><p>a -- b</p>'.replace('<br>', '<br>\n')))
            .toBe('<p>a -- b<br>\na ‹-›- b</p><p>a -- b</p><p>a ‹-›- b</p>');
    });

    it('finds the text of footnotes after all other text', () => {
        expect(mark('x^[a \\-- b] y[^1]\n\n[^1]: a -- b\n\na -- b',
            '<p>x<sup class="footnote-ref">[1]</sup> y<sup class="footnote-ref">[2]</sup></p><p>a -- b</p>'))
            .toContain('<p>a -- b</p>');
    });

    it('only marks dots and parentheses in the marker of a list', () => {
        expect(mark('\\(a) x\n\na\\. x \\. y\n\n\\#. x \\# y',
            '<p>(a) x</p><p>a. x . y</p><p>#. x # y</p>'))
            .toBe('<p>‹(›a) x</p><p>a‹.› x . y</p><p>‹#›. x # y</p>');
    });

    it('leaves text as it is whose source looks different', () => {
        expect(mark('a \\-- b', '<p>c -- d</p>')).toBe('<p>c -- d</p>');
        expect(mark('a \\-- b', '<p>a - b</p>')).toBe('<p>a - b</p>');
        expect(mark('a \\\\ b', '<p>a \\ b</p>')).toBe('<p>a \\ b</p>');
    });
});

describe('startsWithEscapedMarker', () => {
    it.each([
        ['\\(a) x', '(a) x', true],
        ['y\n\\(@a) x', 'y\n(@a) x', true],
        ['a\\. x', 'a. x', true],
        ['y \\(@a) x', 'y (@a) x', false],
        ['(a) \\-- x', '(a) -- x', false]
    ])('looks for a backslash in the marker of %s', (source, html, expected) => {
        const element = render(`<p>${html}</p>`);
        markEscapedBlocks(element, source, OPTIONS);

        expect(startsWithEscapedMarker(element.firstElementChild as Element)).toBe(expected);
    });
});
