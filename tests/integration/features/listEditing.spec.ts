import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { DEFAULT_SETTINGS, type PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';
import { createListAutocompletionKeymap } from '../../../src/editor-extensions/listAutocompletion';
import { createListEditFilter } from '../../../src/editor-extensions/listAutocompletion/utils/listEdit';

type Key = 'Enter' | 'Shift-Enter' | 'Tab' | 'Shift-Tab';

/** Open a text in which `|` is the cursor, or two are the ends of the selection. */
function open(text: string, extensions: Extension = []): EditorView {
    const [before, selected, after] = text.split('|');
    const anchor = before.length;
    return new EditorView({
        state: EditorState.create({
            doc: after === undefined ? before + selected : before + selected + after,
            selection: { anchor, head: after === undefined ? anchor : anchor + selected.length },
            extensions
        })
    });
}

function show({ state }: EditorView): string {
    const { from, to } = state.selection.main;
    const doc = state.doc.toString();
    return doc.slice(0, from) + '|' + (from === to ? '' : `${doc.slice(from, to)}|`) + doc.slice(to);
}

function press(view: EditorView, key: Key, settings: Partial<PandocExtendedMarkdownSettings> = {}): boolean {
    const bindings = createListAutocompletionKeymap(() => ({ ...DEFAULT_SETTINGS, ...settings }));
    return bindings.find(binding => binding.key === key)?.run?.(view) ?? false;
}

function edit(text: string, keys: Key[], settings: Partial<PandocExtendedMarkdownSettings> = {}): string {
    const view = open(text);
    for (const key of keys) {
        press(view, key, settings);
    }
    return show(view);
}

describe('selections in moved lists', () => {
    it.each<[string, Key[], string]>([
        ['- r\n- |a\n- b|', ['Tab'], '- r\n    + |a\n    + b|'],
        ['- r\n- |a\n- b|', ['Tab', 'Tab'], '- r\n        * |a\n        * b|'],
        ['- r\n|- a\n- b|', ['Tab', 'Shift-Tab'], '- r\n|- a\n- b|'],
        ['- a\n    - bb\n    - |c|', ['Shift-Tab'], '- a\n    - bb\n- |c|'],
        ['a. foo\n    3. |x|', ['Shift-Tab'], 'a. foo\nb. |x|'],
        ['- r\n- |a\n  more\n\ntext| end', ['Tab'], '- r\n  + |a\n    more\n\ntext| end']
    ])('keeps the selected text of %j selected after %j', (text, keys, expected) => {
        expect(edit(text, keys)).toBe(expected);
    });
});

describe('list edits which Obsidian changes', () => {
    /** Like Obsidian, which renumbers all lists with `1.` along with other changes. */
    const renumber = EditorState.transactionFilter.of(transaction => {
        const line = transaction.newDoc.line(1);
        return transaction.docChanged && line.text.startsWith('5.')
            ? [transaction, { changes: { from: line.from, to: line.from + 1, insert: '1' }, sequential: true }]
            : transaction;
    });

    it('restores the lines, and leaves other edits alone', () => {
        const view = open('5. a\n6. b|', [createListEditFilter(), renumber]);

        press(view, 'Tab');
        expect(show(view)).toBe('5. a\n    a. b|');

        view.dispatch({ changes: { from: view.state.doc.length, insert: 'c' } });
        expect(view.state.doc.toString()).toBe('1. a\n    a. bc');
    });
});
