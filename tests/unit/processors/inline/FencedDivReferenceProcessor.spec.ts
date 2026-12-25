import { EditorView } from '@codemirror/view';
import { EditorSelection, EditorState } from '@codemirror/state';
import { FencedDivReferenceProcessor } from '../../../../src/live-preview/pipeline/inline/FencedDivReferenceProcessor';
import { ProcessingContext, ContentRegion } from '../../../../src/live-preview/pipeline/types';
import { PlaceholderContext } from '../../../../src/shared/utils/placeholderProcessor';
import { createRenderedView } from '../../../helpers/codemirror';

describe('FencedDivReferenceProcessor', () => {
    let processor: FencedDivReferenceProcessor;
    let view: EditorView;
    let context: ProcessingContext;

    beforeEach(() => {
        processor = new FencedDivReferenceProcessor();
        const container = document.createElement('div');
        document.body.appendChild(container);

        view = new EditorView({
            state: EditorState.create({ doc: 'see @thm:label.' }),
            parent: container
        });

        context = {
            document: view.state.doc,
            view,
            settings: {
                enableListsWithoutPrecedingBlankline: true,
                enableFencedDivs: true,
                enableFencedDivExtras: true
            },
            exampleLabels: new Map(),
            exampleContent: new Map(),
            exampleLineNumbers: new Map(),
            duplicateExampleLabels: new Map(),
            duplicateExampleContent: new Map(),
            customLabels: new Map(),
            rawToProcessed: new Map(),
            duplicateCustomLabels: new Set(),
            placeholderContext: new PlaceholderContext(),
            invalidLines: new Set(),
            contentRegions: [],
            structuralDecorations: [],
            inlineDecorations: [],
            hashMarkers: new Map(),
            definitionState: {
                lastWasItem: false,
                pendingBlankLine: false
            },
            fencedDivLabels: new Map([
                ['thm:label', {
                    label: 'thm:label',
                    title: '',
                    displayName: 'Theorem 1',
                    typeLabel: 'Theorem',
                    typeKey: 'theorem',
                    number: 1,
                    referenceText: 'Theorem 1',
                    blockTitleText: 'Theorem 1',
                    lineNumber: 1,
                    classes: ['theorem'],
                    content: 'content'
                }]
            ])
        } as ProcessingContext;
    });

    afterEach(() => {
        if (view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
    });

    it('finds Pandoc citation syntax for known fenced div labels', () => {
        const region: ContentRegion = {
            from: 0,
            to: view.state.doc.length,
            type: 'normal'
        };

        const matches = processor.findMatches('see @thm:label.', region, context);

        expect(matches).toHaveLength(1);
        expect(matches[0]).toMatchObject({
            from: 4,
            to: 14,
            type: 'fenced-div-ref',
            data: { label: 'thm:label' }
        });
    });

    it('replaces what is not shown of a citation with other text', () => {
        const text = '[see @thm:label] @thm:label [p]';
        const region: ContentRegion = { from: 0, to: text.length, type: 'normal' };
        context.view = createRenderedView(text);
        const matches = processor.findMatches(text, region, context);

        expect(matches.map(({ from, to, type, isStyle, data }) => [from, to, type, isStyle, data.label, data.text]))
            .toEqual([
                [0, 16, 'fenced-div-citation', true, undefined, undefined],
                [0, 1, 'fenced-div-ref', undefined, undefined, ''],
                [5, 16, 'fenced-div-ref', undefined, 'thm:label', ''],
                [17, 31, 'fenced-div-citation', true, undefined, undefined],
                [17, 27, 'fenced-div-ref', undefined, 'thm:label', ''],
                [27, 29, 'fenced-div-ref', undefined, undefined, ', '],
                [30, 31, 'fenced-div-ref', undefined, undefined, '']
            ]);
        expect(processor.createDecoration(matches[0], context).spec).toMatchObject({ class: 'pem-styled-text' });
        expect(processor.createDecoration(matches[1], context).spec.widget).toBeUndefined();
        expect(processor.createDecoration(matches[5], context).spec.widget.toDOM().textContent).toBe(', ');
    });

    it('shows the source of a whole citation at the cursor', () => {
        const text = '[see @thm:label] and @thm:label';
        const at = (anchor: number): number[] => {
            context.view = new EditorView({
                state: EditorState.create({ doc: text, selection: EditorSelection.cursor(anchor) }),
                parent: document.createElement('div')
            });
            return processor.findMatches(text, { from: 0, to: text.length, type: 'normal' }, context)
                .map(({ from }) => from);
        };

        expect(at(2)).toEqual([21]);
        expect(at(16)).toEqual([21]);
        expect(at(18)).toEqual([0, 0, 5, 21]);
    });

    it('ignores unknown citation labels', () => {
        const region: ContentRegion = {
            from: 0,
            to: view.state.doc.length,
            type: 'normal'
        };

        const matches = processor.findMatches('see @missing.', region, context);

        expect(matches).toHaveLength(0);
    });

    it('finds references when the Pandoc list extension is disabled and fenced div extras are enabled', () => {
        context.settings.enableListsWithoutPrecedingBlankline = false;
        const region: ContentRegion = {
            from: 0,
            to: view.state.doc.length,
            type: 'normal'
        };

        const matches = processor.findMatches('see @thm:label.', region, context);

        expect(matches).toHaveLength(1);
    });

    it('does not find references when fenced div extras are disabled', () => {
        context.settings.enableFencedDivExtras = false;
        const region: ContentRegion = {
            from: 0,
            to: view.state.doc.length,
            type: 'normal'
        };

        const matches = processor.findMatches('see @thm:label.', region, context);

        expect(matches).toHaveLength(0);
    });

    it('creates a reference widget with the resolved fenced div reference text', () => {
        const decoration = processor.createDecoration({
            from: 4,
            to: 14,
            type: 'fenced-div-ref',
            data: { label: 'thm:label', region: { from: 0 } }
        }, context);

        const widget = decoration.spec?.widget;
        expect(widget?.constructor.name).toBe('FencedDivReferenceWidget');
        expect(widget?.displayName).toBe('Theorem 1');
    });

    it('supports normal and fenced-div content regions', () => {
        expect(processor.supportedRegions.has('normal')).toBe(true);
        expect(processor.supportedRegions.has('fenced-div-content')).toBe(true);
    });
});
