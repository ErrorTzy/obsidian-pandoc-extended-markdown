import { walkPandocBlocks } from '../../../src/shared/blocks/blockWalker';
import { createDocumentLines } from '../../../src/shared/document/documentTables';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { createBlockOptions } from '../../../src/shared/blocks/blockOptions';
import { convertNotes, describeWithPandoc } from '../../helpers/pandocOracle';

const FORMAT = 'markdown-smart-auto_identifiers-implicit_figures-citations';
/** What can be before a list, on which it depends whether the list needs a blank line. */
const BLOCKS_BEFORE_LIST = [
    '# h', 'a', '- a', '> a', '> - a', '> - a\n\n  b', '[a]: /url', '[a]:\n  /url', '\\title{x}',
    '\\title{x}\n    b', '<?pi?>\n    b', '<section>\n    b', '***',
    'a\n===', 'a\n# b', '| a | b |\n| --- | --- |', '<!-- a -->', '<div>\na\n</div>',
    '<div>\n    a\n</div>', '::: a\nb\n:::', 'a\n```\nb\n```'
];
const LIST_MARKERS = ['- ', '1. ', 'A.  ', '#. '];

function createNotes(): string[] {
    const quote = (depth: number, text: string): string => `${'> '.repeat(depth)}${text}`.trimEnd();
    const depths = [0, 1, 2];
    const counts = [1, 2];
    return Array.from(new Set([
        ...['', ...BLOCKS_BEFORE_LIST].flatMap(before => LIST_MARKERS.map(marker =>
            `${before}${before && '\n'}${marker}x\n    - y`)),
        ...['- ', '1. ', 'A.  ', '#. ', '(@a) '].map(marker => `a\n> ${marker}x\n${marker.replace('a', 'b')}y`),
        ...['- ', '1. ', '10. ', '100. ', 'A.  '].flatMap(parent => ['- ', '1. '].flatMap(child =>
            Array.from({ length: 13 }, (_, indent) => `${parent}x\n${' '.repeat(indent)}${child}y\n- z`))),
        '- x\n  \t- y\n- z',
        '-    x\n \t- y\n- z',
        // Terms and definitions in quotes, with or without a blank line between them.
        ...depths.flatMap(depth => depths.flatMap(first => depths.flatMap(second =>
            [[], [''], [quote(depth, '')]].flatMap(blank => [':', '~'].map(marker => [
                quote(depth, 'Term'),
                ...blank,
                quote(first, `${marker} x`),
                quote(second, `${marker} y`)
            ].join('\n')))))),
        // Definitions in list items.
        ...depths.flatMap(depth => [[], ['']].flatMap(blank => counts.flatMap(count =>
            [['- ', '- '], ['  - ', '- '], ['1. ', '2. '], ['10. ', '11. '], ['100. ', '101. '], ['A.  ', 'B.  ']]
                .flatMap(([marker, next]) => [-marker.length, -1, 0, 1, 3, 4].map(indent => [
                    `${marker}Term`,
                    ...blank,
                    ...Array.from({ length: count }, (_, index) =>
                        `${' '.repeat(marker.length + indent)}: x${index}`),
                    `${next}y`
                ].map(line => quote(depth, line)).join('\n')))))),
        ...Array.from({ length: 7 }, (_, indent) => `Term\n: x\n${' '.repeat(indent)}: y`)
    ]));
}

/** Write each block with its depth: `-` for an item, `:` for a definition, or its text. */
function describeBlocks(note: string, enableListsWithoutPrecedingBlankline: boolean): string[] {
    const blocks: string[] = [];
    const add = (depth: number, text: string): void =>
        void blocks.push(`${'>'.repeat(depth)}${text.replace(/\s+/g, ' ').trim()}`);
    walkPandocBlocks(createDocumentLines(note.split('\n')), createBlockOptions({
        ...DEFAULT_SETTINGS,
        enableListsWithoutPrecedingBlankline
    }), {
        onListItem: ({ depth, texts }, start) => add(depth, /^ {0,3}[:~]/.test(texts[start]) ? ':' : '-'),
        onInlines: ({ depth, texts }, start, end) => add(depth,
            texts.slice(start, end + 1).join('\n').replace(/^# |\n===$/, '')),
        onBlock: ({ depth }, _start, _end, kind) => kind === 'code' && add(depth, 'code'),
        onTable: ({ depth }) => add(depth, 'table')
    });
    return blocks;
}

function describeHtml(html: string): string[] {
    const root = document.createElement('div');
    root.innerHTML = html;
    const blocks: string[] = [];
    const read = (parent: Element, depth: number): void => {
        let text = '';
        const add = (content: string): void => {
            if (content.trim()) {
                blocks.push(`${'>'.repeat(depth)}${content.replace(/\s+/g, ' ').trim()}`);
            }
        };
        parent.childNodes.forEach(node => {
            const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : null;
            if (!element?.matches('ul, ol, li, dl, dt, dd, blockquote, div, section, p, h1, pre, table, hr')) {
                text += node.nodeType === Node.COMMENT_NODE ? '' : node.textContent ?? '';
                return;
            }
            add(text);
            text = '';
            if (element.matches('li, dd')) {
                add(element.tagName === 'LI' ? '-' : ':');
            }
            if (element.matches('pre, table')) {
                add(element.tagName === 'PRE' ? 'code' : 'table');
            } else {
                read(element, depth + (element.matches('li, dd, blockquote') ? 1 : 0));
            }
        });
        add(text);
    };
    read(root, 0);
    return blocks;
}

describeWithPandoc('blocks against installed Pandoc', () => {
    it.each([
        ['with a blank line before lists', FORMAT, false],
        ['without a blank line before lists', `${FORMAT}+lists_without_preceding_blankline`, true]
    ])('are the same %s', (_name, format, enabled) => {
        const notes = createNotes();
        const expected = convertNotes(notes, format);
        const differences = notes.flatMap((note, index) => {
            const shown = describeBlocks(note, enabled).join(' | ');
            const converted = describeHtml(expected[index]).join(' | ');
            return shown === converted ? [] : [{ note, blocks: shown, expected: converted }];
        });

        expect(differences.slice(0, 10)).toEqual([]);
    });
});
