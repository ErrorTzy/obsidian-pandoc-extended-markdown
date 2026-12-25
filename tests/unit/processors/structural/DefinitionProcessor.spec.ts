import type { PandocExtendedMarkdownSettings } from '../../../../src/shared/types/settingsTypes';

import { EditorSelection, EditorState, SelectionRange } from '@codemirror/state';
import { DefinitionProcessor } from '../../../../src/live-preview/pipeline/structural/DefinitionProcessor';
import { createRenderedView } from '../../../helpers/codemirror';
import { createProcessingContext } from '../../../helpers/processingContext';

describe('DefinitionProcessor', () => {
    const processor = new DefinitionProcessor();

    /** Show each line with `T{` and `}` around a term, `•` for a marker, and `|` before other content. */
    const show = (
        text: string,
        settings: Partial<PandocExtendedMarkdownSettings> = {},
        selection: SelectionRange[] = []
    ): string[] => {
        const view = createRenderedView(text, { extensions: EditorState.allowMultipleSelections.of(true) });
        if (selection.length > 0) {
            view.dispatch({ selection: EditorSelection.create(selection) });
        }
        const context = createProcessingContext(view, settings);
        return text.split('\n').map((source, index) => {
            const line = context.document.line(index + 1);
            if (!processor.canProcess(line, context)) {
                return source;
            }
            const { decorations } = processor.process(line, context);
            let shown = source;
            let isContent = false;
            for (const { from, to, decoration: { spec } } of [...decorations].sort((a, b) => b.from - a.from)) {
                const [start, end] = [from - line.from, to - line.from];
                if (spec.widget) {
                    shown = `${shown.slice(0, start)}•${shown.slice(end)}`;
                } else if (spec.class.includes('cm-strong')) {
                    shown = `${shown.slice(0, start)}T{${shown.slice(start, end)}}${shown.slice(end)}`;
                } else if (from === to && spec.class.includes('cm-pem-definition-paragraph')) {
                    isContent = true;
                }
            }
            return isContent && !shown.includes('•') ? `|${shown}` : shown;
        });
    };

    it('shows terms and definitions', () => {
        expect(show('Term\n: one\n~ two\n\nOther\n\n  : three')).toEqual([
            'T{Term}', '•one', '•two', '', 'T{Other}', '', '  •three'
        ]);
    });

    it('needs a term of one line, like Pandoc', () => {
        expect(show(': one')).toEqual([': one']);
        expect(show('a\nb\n: one')).toEqual(['a', 'b', ': one']);
        expect(show('Term\n\n\n: one')).toEqual(['Term', '', '', ': one']);
        expect(show('::: title\n: one\n:::')).toEqual(['::: title', ': one', ':::']);
        expect(show('::: title\nTerm\n: one\n:::')).toEqual(['::: title', 'T{Term}', '•one', ':::']);
    });

    it('marks the paragraphs of a definition, but not its code', () => {
        expect(show('Term\n: one\n  two\n\n    three\n\n        code\n\n    four')).toEqual([
            'T{Term}', '•one', '|  two', '', '|    three', '', '        code', '', '|    four'
        ]);
    });

    it('ends with the definition', () => {
        expect(show('Term\n: one\n\nText\n\n    code\n\n- a\n    - b')).toEqual([
            'T{Term}', '•one', '', 'Text', '', '    code', '', '- a', '    - b'
        ]);
    });

    it('shows definitions in definitions and lists', () => {
        expect(show('Term\n: Parent\n    : one')).toEqual(['T{Term}', '•T{Parent}', '    •one']);
        expect(show('Term\n: one\n\n\tInner\n\t: two')).toEqual(['T{Term}', '•one', '', '|\tT{Inner}', '\t•two']);
        expect(show('- Term\n  : one')).toEqual(['- T{Term}', '  •one']);
    });

    it('has a level for each four columns of indentation', () => {
        const view = createRenderedView('Term\n: Parent\n    : one');
        const context = createProcessingContext(view);
        const classes = [2, 3].map(line =>
            processor.process(context.document.line(line), context).decorations[0].decoration.spec.class);
        expect(classes).toEqual([
            'HyperMD-list-line HyperMD-list-line-1 pem-list-line cm-pem-definition-paragraph',
            'HyperMD-list-line HyperMD-list-line-2 pem-list-line cm-pem-definition-paragraph'
        ]);
    });

    it('lets inline syntax be rendered in the text after the marker', () => {
        const context = createProcessingContext(createRenderedView('Term\n: one'));
        const { contentRegion } = processor.process(context.document.line(2), context);
        expect(contentRegion).toMatchObject({ from: 7, to: 10 });
    });

    it('shows the source of a marker within any selection', () => {
        const { cursor, range } = EditorSelection;
        expect(show('Term\n: one', {}, [cursor(5)])[1]).toBe('|: one');
        expect(show('Term\n: one', {}, [cursor(7)])[1]).toBe('•one');
        expect(show('Term\n: one', {}, [range(0, 6), cursor(9)])[1]).toBe('|: one');
    });

    it('does nothing if definition lists are turned off', () => {
        expect(show('Term\n: one\n\n    two', { enableDefinitionLists: false }))
            .toEqual(['Term', ': one', '', '    two']);
    });
});
