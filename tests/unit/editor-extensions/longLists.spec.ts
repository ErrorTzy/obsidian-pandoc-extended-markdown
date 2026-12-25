import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { createListAutocompletionKeymap } from '../../../src/editor-extensions/listAutocompletion';

describe('list commands in long lists', () => {
    /** Run a command at the end of a document, and count how many lines were parsed. */
    const countParsedLines = (key: string, doc: string): number => {
        const view = {
            state: EditorState.create({ doc, selection: EditorSelection.cursor(doc.length) }),
            dispatch: jest.fn()
        };
        const match = jest.spyOn(String.prototype, 'match');
        const exec = jest.spyOn(RegExp.prototype, 'exec');
        createListAutocompletionKeymap({ ...DEFAULT_SETTINGS, autoRenumberLists: true })
            .filter(binding => binding.key === key)
            .some(binding => binding.run?.(view as unknown as EditorView));
        const count = match.mock.calls.length + exec.mock.calls.length;
        match.mockRestore();
        exec.mockRestore();
        return count;
    };

    const createList = (createItem: (index: number) => string) => (length: number): string =>
        Array.from({ length }, (_, index) => createItem(index)).join('\n');

    it.each<[string, string, (length: number) => string]>([
        ['Enter', 'fancy', createList(() => 'a. item')],
        ['Tab', 'fancy', createList(() => 'a. item')]
    ])('%s reads each item of a %s list a few times', (key, _name, createDocument) => {
        // Twice as many items need about twice as many reads, and not four times.
        const growth = countParsedLines(key, createDocument(400)) /
            countParsedLines(key, createDocument(200));

        expect(growth).toBeLessThan(2.5);
    });
});
