import { ChangeSet, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { createListAutocompletionKeymap } from '../../../src/editor-extensions/listAutocompletion';
import { createListEditFilter } from '../../../src/editor-extensions/listAutocompletion/utils/listEdit';
import { DEFAULT_SETTINGS, type PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';
import { listChanges } from '../../helpers/codemirror';
import { edit, open, press, show, type Key } from '../../helpers/listEditing';

describe('code and math', () => {
    it.each<[string, Key]>([
        ['```\na. code|\n```', 'Enter'],
        ['```\na. x\nc. y|\n```', 'Enter'],
        ['~~~\n- x|\n~~~', 'Enter'],
        ['> ```\n> a. x|\n> ```', 'Enter'],
        ['```\na. x\n\na. y|\n```', 'Enter'],
        ['```\nnot closed yet\n1. x|', 'Enter'],
        ['$$\na. x|\n$$', 'Enter'],
        ['```\na. x|\n```', 'Shift-Enter'],
        ['```\na. x|\n```', 'Tab'],
        ['- item\n  ```\n  code|\n  ```', 'Tab'],
        ['- item\n    - child\n      ```\n      - code|\n      ```', 'Shift-Tab']
    ])('leaves %j to the editor for %s', (text, key) => {
        const view = open(text);
        expect(press(view, key)).toBe(false);
        expect(show(view)).toBe(text);
    });

    it.each<[string, Key, string]>([
        ['1. x|\n```\n1. code\n```\n2. y', 'Enter', '1. x\n2. |\n```\n1. code\n```\n3. y'],
        ['- item\n  ```\n  1. code|\n  ```', 'Enter', '- item\n  ```\n  1. code\n  |\n  ```'],
        ['- $$|\n  a. x\n  $$', 'Enter', '- $$\n  |\n  a. x\n  $$'],
        ['- a\n- b|\n  ```\n  1. code\n  3. code\n  ```', 'Tab',
            '- a\n  - b|\n    ```\n    1. code\n    3. code\n    ```'],
        ['---\ntags:\n- a|\n---', 'Enter', '---\ntags:\n- a\n- |\n---'],
        ['```\ncode\n```\na. x|', 'Enter', '```\ncode\n```\na. x\nb. |']
    ])('keeps the code in %j for %s', (text, key, expected) => {
        expect(edit(text, [key], { enableUnorderedListMarkerCycling: false })).toBe(expected);
    });
});

describe('Enter', () => {
    it.each<[string, string]>([
        ['y. x|', 'y. x\nz. |'],
        ['Y.  x|', 'Y.  x\nZ.  |'],
        ['z. x|', 'z. x\nz. |'],
        ['ix. x|', 'ix. x\nx. |'],
        ['MM. x|', 'MM. x\nMMI. |'],
        ['(@eg1) Example\n(@|)', '(@eg1) Example\n|'],
        ['(@eg1) Example\n(@)|', '(@eg1) Example\n(@)\n(@|) '],
        ['(@) Example content\n(@)|', '(@) Example content\n(@)\n(@|) '],
        ['(@eg1) Example\n(@eg2)|', '(@eg1) Example\n(@eg2)\n(@|) '],
        ['(@eg1) Example content|', '(@eg1) Example content\n(@|) '],
        ['(@eg1) Example\n(@eg2) |', '(@eg1) Example\n(@eg2) \n(@|) '],
        ['#. First item|', '#. First item\n#. |'],
        ['(a) x|\n\nnext', '(a) x\n(b) |\n\nnext'],
        ['(1) x\n(2) y|\n\nnext', '(1) x\n(2) y\n(3) |\n\nnext'],
        ['(iv) x|\n\nnext', '(iv) x\n(v) |\n\nnext'],
        ['(A) [x] y|\n\nnext', '(A) [x] y\n(B) [ ] |\n\nnext'],
        ['(#) x|\n\nnext', '(#) x\n(#) |\n\nnext'],
        ['#) x|\n\nnext', '#) x\n#) |\n\nnext'],
        ['27. item|', '27. item\n28. |'],
        ['9. current|\n10. next', '9. current\n10. |\n11. next'],
        ['A.  parent\n    I.  child|', 'A.  parent\n    I.  child\n    II. |'],
        ['a. parent\n    1. child|', 'a. parent\n    1. child\n    2. |'],
        ['I) parent\n    1. child|', 'I) parent\n    1. child\n    2. |'],
        ['- [ ] xxx|', '- [ ] xxx\n- [ ] |'],
        ['- [x] xxx|', '- [x] xxx\n- [ ] |'],
        ['(@foo) [x] example|', '(@foo) [x] example\n(@) [ ] |'],
        ['#. [x] hash task|', '#. [x] hash task\n#. [ ] |'],
        ['1. [ ] task|\n2. plain', '1. [ ] task\n2. [ ] |\n3. plain'],
        [': text|', ': text\n: |'],
        ['~ text|', '~ text\n~ |'],
        [': [x] text|', ': [x] text\n: |'],
        [': item\n    continuation|', ': item\n    continuation\n    |']
    ])('continues the list of %j', (text, expected) => {
        expect(edit(text, ['Enter'])).toBe(expected);
    });

    it.each<[string, string]>([
        ['(a) x\n(b) |\n\nnext', '(a) x\n|\n\nnext'],
        ['(#) x\n(#) |\n\nnext', '(#) x\n|\n\nnext'],
        ['A.  parent\n    5. |\nnext', 'A.  parent\nB.  |\nnext'],
        ['1. xxx\n2. xxx\n    a. xxx\n    b. |\nnext', '1. xxx\n2. xxx\n    a. xxx\n3. |\nnext'],
        ['I) parent\n    1. child\n    2. |\nnext', 'I) parent\n    1. child\nII) |\nnext'],
        ['a. parent\nb. parent\n    - child\n        i. grandchild\n        ii. grandchild\n        iii. |\nnext', 'a. parent\nb. parent\n    - child\n        i. grandchild\n        ii. grandchild\n    - |\nnext'],
        ['- item 1\n    + |\nnext', '- item 1\n- |\nnext'],
        ['- item 1\n    + item 2\n        * |\nnext', '- item 1\n    + item 2\n    + |\nnext'],
        ['- item 1\n- |\nnext', '- item 1\n|\nnext'],
        ['- [x]|\nnext', '|\nnext'],
        ['- [ ] parent\n    + [x]|\nnext', '- [ ] parent\n- [ ] |\nnext'],
        [':|', '|'],
        ['~|', '|'],
        ['Term 1\n: |', 'Term 1\n|'],
        [': parent\n    ~|', ': parent\n: |']
    ])('takes the marker off the empty item of %j, or continues the list around it', (text, expected) => {
        expect(edit(text, ['Enter'])).toBe(expected);
    });

    it.each([
        'Dr. Smith', 'Yes. I agree', 'etc. and so on', 'He came with\nMr. Smith', 'p. 3', 'Done.', 'OK.',
        'First line\nDone.', 'did. it', 'mild) it', 'aa. x', '    Dr. Smith'
    ])('leaves %j to Obsidian, as its text only looks like a marker', text => {
        const view = open(`${text}|`);

        expect(press(view, 'Enter')).toBe(false);
        expect(show(view)).toBe(`${text}|`);
    });
});

describe('Tab and Shift+Tab', () => {
    it.each<[string, string]>([
        ['(a) x\n(b) |\n\nnext', '(a) x\n    i. |\n\nnext'],
        ['(1) x\n(2) y|\n\nnext', '(1) x\n    a. y|\n\nnext'],
        ['- item 1\n- |\nnext', '- item 1\n    + |\nnext'],
        ['- item 1\n    + item 2\n    + |\nnext', '- item 1\n    + item 2\n        * |\nnext'],
        ['- item 1\n    + item 2\n        * item 3\n        * |\nnext', '- item 1\n    + item 2\n        * item 3\n            - |\nnext'],
        ['1. item 1\n1. |\nnext', '1. item 1\n    a. |\nnext'],
        ['a. |parent\n    1. child\nb. sibling', '    1. |parent\n    1. child\nb. sibling'],
        ['a. parent\nb. parent\n    - child\n    - child\nc. parent\nd. |\nnext', 'a. parent\nb. parent\n    - child\n    - child\nc. parent\n    - |\nnext'],
        ['1. xxx\n2. xxx\n    |xxx\n    - xxx|\n    - xxx', '1. xxx\n    - xxx\n        |xxx\n        + xxx|\n    - xxx'],
        ['1. parent\n    a. [ ] child\n2. [X] done|\nnext', '1. parent\n    a. [ ] child\n    b. [x] done|\nnext'],
        ['1. parent\n    a. [x] child\n2. plain|\nnext', '1. parent\n    a. [x] child\n    b. [ ] plain|\nnext'],
        ['1. parent\n    a. child\n2. [x] done|\nnext', '1. parent\n    a. child\n    b. done|\nnext'],
        [': parent\n: child|', ': parent\n    : child|'],
        [': parent\n    ~ nested\n: child|', ': parent\n    ~ nested\n    ~ child|'],
        ['- normal\n    + nested\n: def|', '- normal\n    + nested\n    : def|'],
        [': term\n    ~ def\n- item|', ': term\n    ~ def\n    + item|']
    ])('indents the item of %j, with the marker of its new depth', (text, expected) => {
        expect(edit(text, ['Tab'])).toBe(expected);
    });

    it.each<[string, string]>([
        ['(a) x\n    i. y|\n\nnext', '(a) x\n(b) y|\n\nnext'],
        ['- item 1\n    + item 2\n        * |\nnext', '- item 1\n    + item 2\n    + |\nnext'],
        ['- item 1\n    + |\nnext', '- item 1\n- |\nnext'],
        ['+ item 1\n+ item 2\n    + |\nnext', '+ item 1\n+ item 2\n+ |\nnext'],
        ['a. parent\nb. parent\n    - child\n    - |\nnext', 'a. parent\nb. parent\n    - child\nc. |\nnext'],
        ['a. parent\nb. parent\n    - child\n        i. grandchild\n        ii. grandchild\n        iii. |\nnext', 'a. parent\nb. parent\n    - child\n        i. grandchild\n        ii. grandchild\n    - |\nnext'],
        [': parent\n    ~|', ': parent\n: |']
    ])('outdents the item of %j, with the marker of its new depth', (text, expected) => {
        expect(edit(text, ['Shift-Tab'])).toBe(expected);
    });
});

describe('settings of lists', () => {
    it.each<[string, Key, string, Partial<PandocExtendedMarkdownSettings>]>([
        ['A. First item|', 'Enter', 'A. First item\nA.  |', { autoRenumberLists: false }],
        ['- item 1\n- |\nnext', 'Tab', '- item 1\n    * |\nnext', { unorderedListMarkerOrder: ['-', '*', '+'] }],
        ['- item 1\n- |\nnext', 'Tab', '- item 1\n    - |\nnext', { enableUnorderedListMarkerCycling: false }],
        ['+ item 1\n    + |\nnext', 'Shift-Tab', '+ item 1\n+ |\nnext', { enableUnorderedListMarkerCycling: false }],
        [
            '1. item 1\n1. |\nnext', 'Tab', '1. item 1\n    A.  |\nnext',
            { orderedListMarkerOrder: ['decimal-period', 'upper-alpha-period', 'upper-roman-period'] }
        ],
        ['1. item 1\n1. |\nnext', 'Tab', '1. item 1\n    1. |\nnext', { enableOrderedListMarkerCycling: false }],
        [
            '1. item 1\n    a. |\nnext', 'Shift-Tab', '1. item 1\n1. |\nnext',
            { orderedListMarkerOrder: ['decimal-period', 'lower-alpha-period', 'lower-roman-period'], autoRenumberLists: false }
        ],
        [
            '1. item 1\n1. |\nnext', 'Tab', '1. item 1\n    1) |\nnext',
            { orderedListMarkerOrder: ['decimal-period', 'decimal-one-paren', 'upper-alpha-one-paren'] }
        ],
        ['a. item\nb. |\nnext', 'Tab', 'a. item\n    ii. |\nnext', { autoRenumberLists: false }],
        [
            'a. item\nb. |\nnext', 'Tab', 'a. item\n    2. |\nnext',
            { orderedListMarkerOrder: ['lower-alpha-period', 'decimal-period', 'upper-alpha-period'], autoRenumberLists: false }
        ],
        ['a. parent\n    1. child|\nnext', 'Shift-Tab', 'a. parent\na. child|\nnext', { autoRenumberLists: false }],
        ['I) parent\nII) |\nnext', 'Tab', 'I) parent\n    2. |\nnext', { autoRenumberLists: false }],
        ['I. parent\nII. |\nnext', 'Tab', 'I. parent\n    2) |\nnext', { autoRenumberLists: false }],
        ['I) parent\n    1. child|\nnext', 'Shift-Tab', 'I) parent\nI) child|\nnext', { autoRenumberLists: false }],
        [
            'I) parent\nII) |\nnext', 'Tab', 'I) parent\n    II) |\nnext',
            { enableOrderedListMarkerCycling: false, autoRenumberLists: false }
        ],
        ['27. item|', 'Enter', '27. item\n27. |', { autoRenumberLists: false }],
        ['A.  parent\n    5. |\nnext', 'Enter', 'A.  parent\nE.  |\nnext', { autoRenumberLists: false }],
        [
            '* item 1\n    - item 2\n        + |\nnext', 'Enter', '* item 1\n    - item 2\n    - |\nnext',
            { unorderedListMarkerOrder: ['*', '-', '+'] }
        ],
        ['+ item 1\n    + |\nnext', 'Enter', '+ item 1\n+ |\nnext', { enableUnorderedListMarkerCycling: false }]
    ])('edits %j on %s to %j with %j', (text, key, expected, settings) => {
        expect(edit(text, [key], settings)).toBe(expected);
    });

    it('leaves the markers of disabled syntax to Obsidian', () => {
        expect(press(open(': text|'), 'Enter', { enableDefinitionLists: false })).toBe(false);
        expect(press(open(':|'), 'Enter', { enableDefinitionLists: false })).toBe(false);
    });

    it('apply as soon as they change', () => {
        let settings: PandocExtendedMarkdownSettings = DEFAULT_SETTINGS;
        const bindings = createListAutocompletionKeymap(() => settings);
        settings = { ...DEFAULT_SETTINGS, unorderedListMarkerOrder: ['-', '*', '+'] };
        const view = open('- a\n- |');
        bindings.find(({ key }) => key === 'Tab')?.run?.(view);

        expect(show(view)).toBe('- a\n    * |');
    });
});

it.each<[string, Key, string[]]>([
    ['text\n\n- a\n- |\nnext', 'Tab', ['    + ']],
    ['9. a|\n10. b', 'Enter', ['\n10. ', '11. b']],
    ['1. a\n2. b\n    a. c\n    b. |\nnext', 'Enter', ['3. ']]
])('only changes the lines of %j which are different after %s', (text, key, inserted) => {
    let changes: ChangeSet | null = null;
    const view = open(text, EditorView.updateListener.of(update => {
        changes = update.changes;
    }));
    press(view, key);

    expect(changes && listChanges(changes).map(({ insert }) => insert)).toEqual(inserted);
});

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
        ['a. foo|ab', 'Enter', false, {}],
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
        ['1. p\n    a. foo|', '1. p\n    a. foo\n       |'],
        [': a|', ': a\n   |']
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
