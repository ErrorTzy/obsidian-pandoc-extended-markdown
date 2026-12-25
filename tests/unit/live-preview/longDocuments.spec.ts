import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, WidgetType } from '@codemirror/view';

import { DEFAULT_SETTINGS } from '../../../src/core/settings';
import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { SmartDashProcessor, SuperscriptProcessor } from '../../../src/live-preview/pipeline/inline';
import { ExampleListProcessor, HashListProcessor } from '../../../src/live-preview/pipeline/structural';
import { SmartDashWidget, TaskCheckboxWidget } from '../../../src/live-preview/widgets';
import { ListBlockValidator } from '../../../src/shared/utils/listBlockValidator';
import { listWidgets, setVisibleRanges } from '../../helpers/codemirror';

describe('long documents in live preview', () => {
    let pipeline: ProcessingPipeline;

    beforeEach(() => {
        pipeline = new ProcessingPipeline(new PluginStateManager());
        pipeline.registerStructuralProcessor(new HashListProcessor());
        pipeline.registerStructuralProcessor(new ExampleListProcessor());
        pipeline.registerInlineProcessor(new SmartDashProcessor());
        pipeline.registerInlineProcessor(new SuperscriptProcessor());
    });

    afterEach(() => jest.restoreAllMocks());

    const createState = (doc: string, cursor = 0): EditorState =>
        EditorState.create({ doc, selection: EditorSelection.cursor(cursor) });

    const createView = (state: EditorState): EditorView => {
        const view = new EditorView({ state });
        setVisibleRanges(view, { from: 0, to: state.doc.length });
        return view;
    };

    const getWidgets = (view: EditorView): WidgetType[] =>
        listWidgets(pipeline.process(view, DEFAULT_SETTINGS));

    it('reads the document once while only the cursor moves', () => {
        const validate = jest.spyOn(ListBlockValidator, 'validateListBlocks');
        const view = createView(createState('text\n\n#. one\n#. two -- three\n\n(@a) four'));
        for (let cursor = 0; cursor < 5; cursor++) {
            view.dispatch({ selection: { anchor: cursor } });
            pipeline.process(view, DEFAULT_SETTINGS);
        }

        expect(validate).toHaveBeenCalledTimes(1);
    });

    it('keeps the elements of widgets after an edit before them', () => {
        const text = '#. one -- two x^2^\n#. three\n\n(@a) four';
        const before = getWidgets(createView(createState(`\n\n${text}`)));
        const after = getWidgets(createView(createState(`more\n\n${text}`)));

        expect(before.map(widget => widget.constructor.name)).toEqual(expect.arrayContaining(
            ['HashListMarkerWidget', 'SmartDashWidget', 'SuperscriptWidget', 'ExampleListMarkerWidget']));
        // The editor only creates elements for widgets which are not equal to earlier ones.
        expect(after.map((widget, index) => widget.eq(before[index]))).toEqual(before.map(() => true));
    });

    it('moves the cursor to where a widget is, and not to where it was created', () => {
        const dispatch = jest.fn();
        const contentDOM = document.createElement('div');
        const view = {
            contentDOM, dispatch, focus: jest.fn(), posAtDOM: () => 25
        } as unknown as EditorView;
        const element = new SmartDashWidget('--', view, 5).toDOM();
        contentDOM.append(element);
        element.dispatchEvent(new MouseEvent('mousedown'));

        expect(dispatch).toHaveBeenCalledWith({ selection: { anchor: 25 } });
    });

    it('toggles the task where a checkbox is, and not where it was created', () => {
        const dispatch = jest.fn();
        const contentDOM = document.createElement('div');
        const view = {
            contentDOM, dispatch, state: createState('new line\n- [ ] task'), posAtDOM: () => 11
        } as unknown as EditorView;
        const element = new TaskCheckboxWidget(' ', view, 2).toDOM();
        contentDOM.append(element);
        element.querySelector('input')?.dispatchEvent(new Event('input'));

        expect(dispatch).toHaveBeenCalledWith({ changes: { from: 12, to: 13, insert: 'x' } });
    });

    it('shows the source of what follows a thousand elements in one line', () => {
        const createLine = (count: number): string => `\n${'a -- '.repeat(count)}`;

        expect(getWidgets(createView(createState(createLine(1000))))).toHaveLength(1000);
        expect(getWidgets(createView(createState(createLine(5000))))).toHaveLength(1000);
    });
});
