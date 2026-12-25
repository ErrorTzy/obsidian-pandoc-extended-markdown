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

describe('text of moved items', () => {
    it.each<[string, Key, string]>([
        ['(@a) p\n(@ab) x|', 'Tab', '(@a) p\n    (@ab) x|'],
        ['(@a) p\n    (@ab) |', 'Shift-Tab', '(@a) p\n(@ab) |'],
        ['{::P} p\n{::P(#b)} x|', 'Tab', '{::P} p\n    {::P(#b)} x|'],
        ['{::P} p\n(@ab) x|', 'Tab', '{::P} p\n    (@ab) x|']
    ])('keeps the label in %j on %s', (text, key, expected) => {
        expect(edit(text, [key])).toBe(expected);
    });

    it.each<[string, Key, string]>([
        ['- p\n    - a|\n\t\tmore text', 'Shift-Tab', '- p\n- a|\n    more text'],
        ['- p\n- r\n  - a|\n\tmore text', 'Shift-Tab', '- p\n- r\n- a|\n  more text'],
        ['1. p\n\t- a|\n        more text', 'Tab', '1. p\n        + a|\n            more text']
    ])('keeps the text below %j on %s, whether tabs or spaces indent it', (text, key, expected) => {
        expect(edit(text, [key])).toBe(expected);
    });

    it('puts the cursor into a new label with both keys', () => {
        expect(edit('(@a) p\n    - |', ['Enter'])).toBe('(@a) p\n(@|) ');
        expect(edit('(@a) p\n    - |', ['Shift-Tab'])).toBe('(@a) p\n(@|) ');
    });
});

describe('Enter in an empty item below a Roman numeral', () => {
    it.each([true, false])('continues the list of the parent with autoRenumberLists %s', autoRenumberLists => {
        const list = 'i. a\nii. b\niii. c\niv. d\nv. e\n';
        expect(edit(`${list}    - |`, ['Enter'], { autoRenumberLists })).toBe(`${list}vi. |`);
    });
});

describe('Enter before a child block', () => {
    it.each<[string, string]>([
        ['1. a|bcdef\n    - child', '1. a\n    |bcdef\n    - child'],
        ['- a|bcdef\n    - child', '- a\n    |bcdef\n    - child'],
        ['- |abc\n  more', '- \n  |abc\n  more'],
        ['1. a|\n    more\n    - child', '1. a\n    more\n    - |\n    - child']
    ])('splits %j', (text, expected) => {
        expect(edit(text, ['Enter'])).toBe(expected);
    });
});

describe('keys without anything to do', () => {
    it.each<[string, Key, boolean, Partial<PandocExtendedMarkdownSettings>]>([
        ['- a|', 'Shift-Tab', true, {}],
        ['a. |', 'Enter', false, { enableFancyLists: false }],
        ['1. p\n    a. foo\n   text|', 'Enter', false, {}],
        ['1. p\n    a. foo\n   text|', 'Tab', false, {}],
        ['1. a|b|', 'Enter', false, {}],
        ['1. p\n    te|x|t', 'Enter', false, {}]
    ])('leaves %j as it is on %s', (text, key, isHandled, settings) => {
        const view = open(text);

        expect(press(view, key, settings)).toBe(isHandled);
        expect(show(view)).toBe(text);
    });
});

describe('Shift+Enter', () => {
    it.each([
        ['1. a|', '1. a\n   |'],
        ['1. p\n    a. foo|', '1. p\n    a. foo\n       |']
    ])('continues the item of %j', (text, expected) => {
        expect(edit(text, ['Shift-Enter'])).toBe(expected);
    });

    it('adds a line to which Enter and Tab belong too', () => {
        const view = open('1. p\n    a. foo|');
        press(view, 'Shift-Enter');
        view.dispatch(view.state.replaceSelection('more'));

        expect(press(view, 'Enter')).toBe(true);
        expect(show(view)).toBe('1. p\n    a. foo\n       more\n       |');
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
