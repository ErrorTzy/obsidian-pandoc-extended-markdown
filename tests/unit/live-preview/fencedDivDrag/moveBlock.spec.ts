import { EditorState, Text } from '@codemirror/state';
import { PandocExtendedMarkdownSettings } from '../../../../src/shared/types/settingsTypes';
import { findDivAtRail, LineRange, moveBlock } from '../../../../src/live-preview/fencedDivDrag/moveBlock';

describe('findDivAtRail', () => {
    const settings = {} as PandocExtendedMarkdownSettings;
    const findDiv = (lines: string[], line: number, railDepth: number) =>
        findDivAtRail(Text.of(lines), line, railDepth, settings);

    const nested = [
        '::: {.outer}',
        'Outer text',
        '',
        '::: {.inner}',
        'Inner text',
        ':::',
        'Back outside',
        ':::',
        'Text'
    ];

    it('finds the outer block by its rail beside the inner one', () => {
        expect(findDiv(nested, 5, 1)).toEqual({ startLine: 1, endLine: 8 });
    });

    it('finds the inner block by its own rail', () => {
        expect(findDiv(nested, 5, 2)).toEqual({ startLine: 4, endLine: 6 });
    });

    it('only finds blocks around the line', () => {
        expect(findDiv(nested, 7, 2)).toBeNull();
        expect(findDiv(nested, 9, 1)).toBeNull();
    });

    it('does not end a block at a fence in its code', () => {
        const lines = ['::: note', '```', ':::', '```', 'more', ':::', '', 'Text'];
        expect(findDiv(lines, 1, 1)).toEqual({ startLine: 1, endLine: 6 });
        expect(findDiv(lines, 5, 1)).toEqual({ startLine: 1, endLine: 6 });
    });

    it('does not find blocks which are never closed', () => {
        const lines = ['::: outer', '', '::: inner', 'text', ':::'];
        expect(findDiv(['::: note'], 1, 1)).toBeNull();
        expect(findDiv(lines, 1, 1)).toBeNull();
        expect(findDiv(lines, 4, 2)).toEqual({ startLine: 3, endLine: 5 });
    });
});

describe('moveBlock', () => {
    const block = ['::: {.note}', 'Alpha', ':::'];

    /** Move the block, whose lines stand for `block`, and show the cursor as `|`. */
    const move = (lines: string[], insertLine: number): string[] | null => {
        const source = lines.flatMap(line => line === 'block' ? block : [line]);
        const startLine = source.indexOf(block[0]) + 1;
        const range: LineRange = { startLine, endLine: startLine + block.length - 1 };
        const state = EditorState.create({ doc: source.join('\n') });
        const spec = moveBlock(state.doc, range, insertLine);
        if (!spec) {
            return null;
        }
        const { doc, selection } = state.update(spec).state;
        const text = `${doc.sliceString(0, selection.main.head)}|${doc.sliceString(selection.main.head)}`;
        return text.replace(`|${block.join('\n')}`, 'block').split('\n');
    };

    it('separates the block from the text around its new place', () => {
        expect(move(['Intro', 'block', 'Middle', 'Target'], 6))
            .toEqual(['Intro', 'Middle', '', 'block', '', 'Target']);
        expect(move(['First', 'Target', '', 'block', '', 'Tail'], 2))
            .toEqual(['First', '', 'block', '', 'Target', '', 'Tail']);
    });

    it('needs no blank lines at the ends of the note', () => {
        expect(move(['Intro', 'block', 'Tail'], 1)).toEqual(['block', '', 'Intro', 'Tail']);
        expect(move(['Intro', 'block', 'Tail'], 6)).toEqual(['Intro', 'Tail', '', 'block']);
        expect(move(['Intro', '', 'block'], 1)).toEqual(['block', '', 'Intro']);
        expect(move(['block', 'Tail', ''], 6)).toEqual(['Tail', '', 'block']);
    });

    it('keeps one blank line at the old place', () => {
        expect(move(['Intro', '', 'block', '', 'Middle', 'Target'], 8))
            .toEqual(['Intro', '', 'Middle', '', 'block', '', 'Target']);
    });

    it('keeps the lines apart which were around the block', () => {
        expect(move(['Intro', '', 'block', '::: {.tip}', 'Beta', ':::', '', 'Target'], 10))
            .toEqual(['Intro', '', '::: {.tip}', 'Beta', ':::', '', 'block', '', 'Target']);
        expect(move(['Intro', '', 'block', 'Next', '', 'Target'], 8))
            .toEqual(['Intro', '', 'Next', '', 'block', '', 'Target']);
    });

    it('does nothing within the block and beside it', () => {
        for (const insertLine of [2, 3, 4, 5, 6]) {
            expect(move(['Intro', '', 'block', '', 'Tail'], insertLine)).toBeNull();
        }
    });
});
