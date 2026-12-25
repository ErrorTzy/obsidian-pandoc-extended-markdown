import {
    checkPandocFormatting,
    formatToPandocStandard
} from '../../../src/editor-extensions/pandocFormatting';
import {
    DEFAULT_SETTINGS,
    type PandocExtendedMarkdownSettings
} from '../../../src/shared/types/settingsTypes';

const getSettings = (enableListsWithoutPrecedingBlankline: boolean): PandocExtendedMarkdownSettings =>
    ({ ...DEFAULT_SETTINGS, enableListsWithoutPrecedingBlankline });
const format = (...lines: string[]): string[] =>
    formatToPandocStandard(lines.join('\n'), getSettings(false)).split('\n');
const check = (lines: string[], isLenient = false): string[] =>
    checkPandocFormatting(lines.join('\n'), getSettings(isLenient))
        .map(({ line, message }) => `${line}: ${message}`);

describe('Format document to pandoc standard', () => {
    it('adds the blank lines which lists and headings need', () => {
        expect(format('Text', '- a', '- b', 'More', '# Title', 'End')).toEqual(
            ['Text', '', '- a', '- b', '', 'More', '', '# Title', '', 'End']);
        expect(format('Term', ': definition', 'Next term', ': definition', ': another')).toEqual(
            ['Term', ': definition', '', 'Next term', ': definition', ': another']);
        expect(format('::: note', '- a', ':::')).toEqual(['::: note', '- a', ':::']);
    });

    it('adds the second space after capital letters', () => {
        expect(format('A. one', 'B. two', 'I) three')).toEqual(['A.  one', 'B.  two', 'I) three']);
    });

    it.each<[string, string[]]>([
        ['code', ['```bash', 'echo a', '# comment', '- b', '', '', 'A. c', '```']],
        ['code in a list', ['- a', '  ```', '# comment', '  - b', 'text', '  ```']],
        ['indented code', ['Text', '', '    # comment', '    - a', '    b']],
        ['properties', ['---', 'tags:', '- a', '- b', 'text: |', '  # a', '', '', '  b', '---']],
        ['math', ['$$', 'a', '- b', '$$']],
        ['TeX', ['\\begin{quote}', '# a', '- b', '\\end{quote}']],
        ['HTML', ['<pre>', '# a', '- b', '</pre>']],
        ['text of items', ['- a', '  continued', '- b', '    - c', '      continued', '- d']],
        ['empty lines', ['Text', '', '', '', 'Text']],
        ['custom labels, which are split from their paragraph', ['Text', '{::P} a', '{::Q} b']],
        ['quotes', ['> Text', '> - a', '> # b']]
    ])('does not change %s', (_name, lines) => {
        expect(format(...lines)).toEqual(lines);
        expect(check(lines)).toEqual([]);
    });

    it('leaves nothing to report', () => {
        const parts = ['- a', '  - b', '1. c', 'text', '# d', 'A. e', ': f', '', '```', '  more', '> g',
            '---', '| h |', '$$', '::: i', ':::', '{::P} j', '    k'];
        for (let seed = 1; seed <= 3000; seed++) {
            const lines = Array.from({ length: 7 }, (_, index) =>
                parts[Math.floor(Math.abs(Math.sin(seed * 7 + index) * 10000)) % parts.length]);
            const formatted = format(...lines);

            expect({ lines, issues: check(formatted) }).toEqual({ lines, issues: [] });
            expect(formatted.filter(Boolean).map(line => line.replace('A.  ', 'A. ')))
                .toEqual(lines.filter(Boolean));
        }
    });
});

describe('Check pandoc formatting', () => {
    it('reports what the other command changes, by line', () => {
        expect(check(['Text', '- a', 'More', '# Title', 'End', '', 'A. b'])).toEqual([
            '2: List cannot interrupt a paragraph',
            '3: Text after a list needs an empty line before it',
            '4: Heading should have an empty line before it',
            '4: Heading should have an empty line after it',
            '7: Capital letter list with period requires at least 2 spaces after marker'
        ]);
    });

    it('accepts lists within paragraphs if Pandoc does', () => {
        expect(check(['Text', '- a'], false)).toEqual(['2: List cannot interrupt a paragraph']);
        expect(check(['Text', '- a'], true)).toEqual([]);
    });

    it('accepts a list after a TeX environment, which is no paragraph', () => {
        expect(check(['\\begin{quote}', 'raw TeX content', '\\end{quote}', '- item'])).toEqual([]);
    });
});
