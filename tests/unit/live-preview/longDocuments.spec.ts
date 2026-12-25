import type { WidgetType } from '@codemirror/view';

import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { App, Component } from 'obsidian';
import { DocumentLines } from '../../../src/live-preview/pipeline/context/documentLines';
import { createDecorations } from '../../../src/live-preview/pipeline/createDecorations';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { listDecorations, listWidgets, setVisibleRanges } from '../../helpers/codemirror';

const HOST = { app: new App(), component: new Component() };
const SETTINGS = normalizeSettings({});

/** Open a note whose lines in the ranges are visible. The cursor is at its start. */
function createView(lines: readonly string[], ...ranges: Array<[first: number, last: number]>): EditorView {
    const view = new EditorView({ state: EditorState.create({ doc: lines.join('\n') }) });
    const { doc } = view.state;
    const shown = ranges.length > 0 ? ranges : [[1, doc.lines]];
    setVisibleRanges(view, ...shown.map(([first, last]) => ({ from: doc.line(first).from, to: doc.line(last).to })));
    return view;
}

const getWidgets = (view: EditorView): WidgetType[] => listWidgets(createDecorations(view, SETTINGS, HOST));

/** Get what the lines with widgets show, by the numbers of the lines. */
function showWidgets(view: EditorView): Record<number, string> {
    const shown: Record<number, string> = {};
    for (const { from, spec } of listDecorations(createDecorations(view, SETTINGS, HOST))) {
        if (spec.widget) {
            const { number } = view.state.doc.lineAt(from);
            shown[number] = `${shown[number] ?? ''}${spec.widget.toDOM(view).textContent}`;
        }
    }
    return shown;
}

describe('long documents in Live Preview', () => {
    const LINES = Array.from({ length: 1500 }, () => 'text');
    const withLines = (changes: Record<number, string>): string[] =>
        LINES.map((line, index) => changes[index + 1] ?? line);

    afterEach(() => jest.restoreAllMocks());

    it('are only read once while the cursor moves', () => {
        const read = jest.spyOn(DocumentLines, 'read');
        const view = createView(['text', '', '#. one', '#. two -- three', '', '(@a) four']);
        for (let anchor = 0; anchor < 5; anchor++) {
            view.dispatch({ selection: { anchor } });
            createDecorations(view, SETTINGS, HOST);
        }
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('only have decorations around the visible lines, wherever the cursor is', () => {
        const get = jest.spyOn(DocumentLines.prototype, 'get');
        const syntax = Object.fromEntries([1, 879, 880, 900, 920, 921].map(number => [number, `^${number}^`]));
        expect(showWidgets(createView(withLines(syntax), [900, 900])))
            .toEqual({ 880: '880', 900: '900', 920: '920' });
        expect(get).toHaveBeenCalledTimes(41);
    });

    it('have no decorations in folded text between visible lines', () => {
        const get = jest.spyOn(DocumentLines.prototype, 'get');
        expect(showWidgets(createView(withLines({ 100: '^a^', 750: '^b^', 1400: '^c^' }), [100, 100], [1400, 1400])))
            .toEqual({ 100: 'a', 1400: 'c' });
        expect(get).toHaveBeenCalledTimes(42);
    });

    it('have numbers which depend on lines that are not visible', () => {
        const lines = withLines({ 9: '', 10: '(@a) x', 149: '', 150: '(@b) x', 299: '', 300: '(@c) see (@b)' });
        expect(showWidgets(createView(lines, [300, 300]))).toEqual({ 300: '(3) (2)' });
    });

    it('keep the elements of widgets after an edit before them', () => {
        const lines = ['', '#. one -- two x^2^', '#. three', '', '(@a) four {::P}', '', '{::P} five (@a)'];
        const view = createView(['', ...lines]);
        const before = getWidgets(view);
        view.dispatch({ changes: { from: 0, insert: 'more' } });
        const after = getWidgets(view);

        expect(before).toHaveLength(8);
        // The editor only creates elements for widgets which are not equal to earlier ones.
        expect(after.map((widget, index) => widget.eq(before[index]))).toEqual(before.map(() => true));
    });

    it('show the source of what follows a thousand elements in one line', () => {
        expect(getWidgets(createView(['', 'a -- '.repeat(1000)]))).toHaveLength(1000);
        expect(getWidgets(createView(['', 'a -- '.repeat(5000)]))).toHaveLength(1000);
    });
});
