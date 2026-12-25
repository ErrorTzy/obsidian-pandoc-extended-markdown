import type { PandocExtendedMarkdownSettings } from '../../../../src/shared/types/settingsTypes';

import { EditorSelection } from '@codemirror/state';
import { FencedDivProcessor } from '../../../../src/live-preview/pipeline/structural/FencedDivProcessor';
import { createRenderedView } from '../../../helpers/codemirror';
import { createProcessingContext } from '../../../helpers/processingContext';

describe('FencedDivProcessor', () => {
    const processor = new FencedDivProcessor();

    /** Process some lines, or all of them, optionally with the cursor at a position. */
    const process = (
        text: string,
        settings: Partial<PandocExtendedMarkdownSettings> = {},
        cursor?: number
    ) => {
        const view = createRenderedView(text);
        if (cursor !== undefined) {
            view.dispatch({ selection: EditorSelection.cursor(cursor) });
        }
        const context = createProcessingContext(view, settings);
        return text.split('\n').map((_, index) => {
            const line = context.document.line(index + 1);
            if (!processor.canProcess(line, context)) {
                return null;
            }
            const { decorations, skipFurtherProcessing } = processor.process(line, context);
            return {
                classes: decorations[0].decoration.spec.class as string,
                marker: decorations[1]?.decoration.spec,
                title: decorations[1]?.decoration.spec.widget?.toDOM(view) as HTMLElement | undefined,
                skipFurtherProcessing
            };
        });
    };

    it('frames a div and hides its fences', () => {
        const [opening, content, closing, after] = process('::: {.theorem #thm:label}\ntext\n:::\nafter');

        expect(opening?.classes).toBe('cm-pem-fenced-div-line cm-pem-fenced-div-open cm-pem-fenced-div-theorem');
        expect(opening?.marker.widget.constructor.name).toBe('FencedDivHeaderWidget');
        expect(opening?.title?.className).toContain('pem-fenced-div-title');
        expect(opening?.title?.textContent).toBe('Theorem');
        expect(opening?.title?.dataset.pandocDivId).toBe('thm:label');
        expect(content?.classes).toContain('cm-pem-fenced-div-content');
        expect(closing?.classes).toContain('cm-pem-fenced-div-close');
        expect(closing?.marker.widget.constructor.name).toBe('FencedDivClosingWidget');
        expect(closing?.title?.textContent).toBe('');
        expect(after).toBeNull();
    });

    it('lets other processors render the content', () => {
        expect(process('::: note\ntext\n:::').map(line => line?.skipFurtherProcessing)).toEqual([true, false, true]);
    });

    it('marks the last line of the content', () => {
        expect(process('::: note\na\n\nb\n:::').map(line => line?.classes.includes('content-end')))
            .toEqual([false, false, false, true, false]);
    });

    it('adds a class for each class of the div', () => {
        for (const line of process('::: {.class1 .class2 #multi}\ntext\n:::')) {
            expect(line?.classes).toContain('cm-pem-fenced-div-class1 cm-pem-fenced-div-class2');
        }
    });

    it('tells nested divs apart by their depth', () => {
        const depths = process('::: outer\n::: inner\ntext\n:::\ntext\n:::')
            .map(line => line?.classes.match(/fenced-div-inner cm-pem-fenced-div-depth-(\d)/)?.[1]);
        expect(depths).toEqual([undefined, '2', '2', '2', undefined, undefined]);
    });

    it.each([
        ['numbers', '::: {.theorem title="Theorem &"}', {}, 'Theorem 1'],
        ['class names', '::: Label', {}, 'Label'],
        ['readable shorthand', '::: Theorem #thm data=1', {}, 'Theorem'],
        ['no text without the extras', '::: {.theorem title="Theorem &"}', { enableFencedDivExtras: false }, '']
    ])('shows a title with %s', (_name, opening, settings, title) => {
        expect(process(`${opening}\ntext\n:::`, settings)[0]?.title?.textContent).toBe(title);
    });

    it('shows the source of the fence with the cursor, including its ends', () => {
        const text = '::: note\ntext\n:::';
        const isSource = (cursor: number): boolean[] => process(text, {}, cursor)
            .map(line => line?.marker?.class === 'cm-pem-fenced-div-marker-cursor');

        expect(isSource(0)).toEqual([true, false, false]);
        expect(isSource('::: note'.length)).toEqual([true, false, false]);
        expect(isSource('::: note\nte'.length)).toEqual([false, false, false]);
        expect(isSource(text.length)).toEqual([false, false, true]);
    });

    it.each([
        ['readable shorthand which is turned off', '::: Theorem #thm data=1', { enableReadableFencedDivSyntax: false }],
        ['attributes with commas', '::: {.theorem, #thm:label}', {}],
        ['a fence without attributes', '::::', {}],
        ['fenced divs which are turned off', '::: note', { enableFencedDivs: false }]
    ])('ignores %s', (_name, opening, settings) => {
        expect(process(`${opening}\ntext\n:::`, settings)).toEqual([null, null, null]);
    });
});
