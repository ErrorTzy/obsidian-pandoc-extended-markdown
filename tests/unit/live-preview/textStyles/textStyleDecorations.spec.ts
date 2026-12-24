import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { CSS_CLASSES } from '../../../../src/core/constants';
import { createTextStyleDecorations } from '../../../../src/live-preview/textStyles/textStyleDecorations';
import { InlineMathWidget } from '../../../../src/live-preview/widgets';
import * as documentSpans from '../../../../src/shared/textStyles/documentSpans';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';

interface FoundDecoration {
    text: string;
    isMath: boolean;
    class?: string;
}

/** Decorate a document whose cursor is at its end. */
function decorate(source: string): FoundDecoration[] {
    const doc = `${source}\n\nend`;
    const view = new EditorView({
        state: EditorState.create({ doc, selection: EditorSelection.single(doc.length) }),
        parent: document.createElement('div')
    });
    const found: FoundDecoration[] = [];
    (createTextStyleDecorations(view, normalizeSettings({})) as any)
        .iter((from: number, to: number, { spec }: any) => {
            found.push({
                text: doc.slice(from, to),
                isMath: spec.widget instanceof InlineMathWidget,
                class: spec.class
            });
        });
    return found;
}

describe('createTextStyleDecorations', () => {
    it('renders math of one line in styled text', () => {
        const math = decorate('[a $$x$$ b]{.underline}').filter(({ isMath }) => isMath);

        expect(math.map(({ text }) => text)).toEqual(['$$x$$']);
    });

    // CodeMirror does not open a note in which a plugin replaces a line break.
    it.each([
        ['on a line of its own', '[a $$\nx\n$$ b]{.smallcaps}'],
        ['before a line break', '[a $$x\n$$ b]{.smallcaps}'],
        ['after a line break', '[$$\nx$$]{.smallcaps}'],
        ['in a quote', '> [a $$\n> x\n> $$ b]{.smallcaps}'],
        ['on several lines', '[a $$x\ny$$ b]{.smallcaps}']
    ])('keeps the source of math whose formula is %s', (_name, source) => {
        const decorations = decorate(source);
        const exempt = decorations.filter(found => found.class === CSS_CLASSES.STYLED_EXEMPT);

        expect(decorations.filter(({ isMath, text }) => isMath || text.includes('\n'))).toEqual([]);
        expect(exempt.map(({ text }) => text).join(''))
            .toBe(source.replace(/\n(?:> )?/g, '').match(/\$\$.*\$\$/)?.[0]);
    });

    it('leaves a document as it is which cannot be parsed', () => {
        const parse = jest.spyOn(documentSpans, 'findDocumentSpans').mockImplementation(() => {
            throw new RangeError('Maximum call stack size exceeded');
        });

        expect(decorate('[a]{.underline}')).toEqual([]);
        expect(parse).toHaveBeenCalledTimes(1);
        parse.mockRestore();
    });
});
