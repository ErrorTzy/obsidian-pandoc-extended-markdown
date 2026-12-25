import { createListAutocompletionKeymap } from '../../../src/editor-extensions/listAutocompletion';
import { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';
import { CommandView, createCommandView } from '../../helpers/codemirror';

describe('Definition list autocompletion', () => {
    let mockSettings: PandocExtendedMarkdownSettings;
    let keybindings: any[];

    beforeEach(() => {
        mockSettings = {
            enablePandocMarkdown: true,
            enablePandocExtendedMarkdown: true,
            enableExampleLists: true,
            enableDefinitionLists: true,
            enableFancyLists: true,
            enableHashAutoNumber: true,
            enableOrderedListMarkerCycling: true,
            enableUnorderedListMarkerCycling: true,
            orderedListMarkerOrder: [
                'decimal-period',
                'lower-alpha-period',
                'lower-roman-period',
                'upper-alpha-period',
                'upper-roman-period',
                'decimal-one-paren',
                'lower-alpha-one-paren',
                'lower-roman-one-paren',
                'upper-alpha-one-paren',
                'upper-roman-one-paren'
            ],
            unorderedListMarkerOrder: ['-', '+', '*'],
            autoRenumberLists: false,
            enableLogging: false
        };
        keybindings = createListAutocompletionKeymap(mockSettings);
    });

    /** Press a key where `|` is in a text. */
    function runKey(key: string, markedDoc: string): { handled: boolean; doc: string; view: CommandView } {
        const view = createCommandView(markedDoc.replace('|', ''), markedDoc.indexOf('|'));
        const handled = keybindings.find(binding => binding.key === key).run(view);

        return { handled, doc: view.state.doc.toString(), view };
    }

    it('continues colon and tilde definition items on Enter', () => {
        expect(runKey('Enter', ': text|').doc).toBe(': text\n: ');
        expect(runKey('Enter', '~ text|').doc).toBe('~ text\n~ ');
    });

    it('does not treat definition item checkbox-looking content as a task item', () => {
        expect(runKey('Enter', ': [x] text|').doc).toBe(': [x] text\n: ');
    });

    it('removes top-level empty definition markers on Enter', () => {
        expect(runKey('Enter', ':|').doc).toBe('');
        expect(runKey('Enter', '~|').doc).toBe('');
    });

    it('removes a top-level empty definition marker after a term line', () => {
        expect(runKey('Enter', 'Term 1\n: |').doc).toBe('Term 1\n');
    });

    it('returns empty nested definition items to the parent definition marker', () => {
        expect(runKey('Enter', ': parent\n    ~|').doc).toBe(': parent\n: ');
        expect(runKey('Shift-Tab', ': parent\n    ~|').doc).toBe(': parent\n: ');
    });

    it('uses the definition parent marker when indenting without a nested override', () => {
        expect(runKey('Tab', ': parent\n: child|').doc).toBe(': parent\n    : child');
    });

    it('uses an existing target-depth definition marker override when indenting', () => {
        expect(runKey('Tab', ': parent\n    ~ nested\n: child|').doc)
            .toBe(': parent\n    ~ nested\n    ~ child');
    });

    it('keeps definition items out of normal list marker families', () => {
        expect(runKey('Tab', '- normal\n    + nested\n: def|').doc)
            .toBe('- normal\n    + nested\n    : def');
    });

    it('keeps normal list items from using definition marker depth overrides', () => {
        expect(runKey('Tab', ': term\n    ~ def\n- item|').doc)
            .toBe(': term\n    ~ def\n    + item');
    });

    it('preserves continuation indentation under definition items on Enter', () => {
        expect(runKey('Enter', ': item\n    continuation|').doc)
            .toBe(': item\n    continuation\n    ');
    });

    it('inserts an extended-list continuation line on Shift+Enter', () => {
        expect(runKey('Shift-Enter', ': item|').doc).toBe(': item\n   ');
    });

    it('does not handle definition markers when definition lists are disabled', () => {
        mockSettings.enableDefinitionLists = false;
        keybindings = createListAutocompletionKeymap(mockSettings);

        const nonEmpty = runKey('Enter', ': text|');
        const empty = runKey('Enter', ':|');

        expect(nonEmpty.handled).toBe(false);
        expect(nonEmpty.view.dispatch).not.toHaveBeenCalled();
        expect(empty.handled).toBe(false);
        expect(empty.view.dispatch).not.toHaveBeenCalled();
    });
});
