import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { DEFAULT_SETTINGS, PandocExtendedMarkdownSettings } from '../../../src/core/settings';
import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { FencedDivProcessor } from '../../../src/live-preview/pipeline/structural/FencedDivProcessor';
import { listDecorations, setVisibleRanges } from '../../helpers/codemirror';

/** Get the numbers of the lines which the pipeline goes through. The first processor sees all of them. */
function getProcessedLines(view: EditorView, settings: PandocExtendedMarkdownSettings): number[] {
    const canProcess = jest.spyOn(FencedDivProcessor.prototype, 'canProcess');
    new ProcessingPipeline(new PluginStateManager()).process(view, settings);
    const lines = canProcess.mock.calls.map(([line]) => line.number);
    canProcess.mockRestore();
    return lines;
}

describe('ProcessingPipeline long document performance', () => {
    let settings: PandocExtendedMarkdownSettings;

    beforeEach(() => {
        settings = {
            ...DEFAULT_SETTINGS,
            enableListsWithoutPrecedingBlankline: true,
            enableCustomLabelLists: false,
            enableFencedDivs: false,
            enableFencedDivExtras: false,
            enableUnorderedListMarkerStyles: false
        };
    });

    it('does not run structural decoration processing across every line of a long document', () => {
        const lines = getProcessedLines(createLongDocumentView(1500, 900, 1), settings);

        expect(lines.length).toBeLessThan(350);
        expect(lines).not.toContain(1);
        expect(lines).toContain(900);
    });

    it('does not process source hidden between folded headings that are both visible', () => {
        const lines = createLongDocumentLines(1500);
        lines[99] = '# First folded heading';
        lines[1399] = '# Second folded heading';
        const view = createViewAtLine(lines.join('\n'), 100, 100);
        const firstHeading = view.state.doc.line(100);
        const secondHeading = view.state.doc.line(1400);

        setVisibleRanges(view, firstHeading, secondHeading);

        const processedLines = getProcessedLines(view, settings);
        expect(processedLines).toContain(100);
        expect(processedLines).toContain(1400);
        expect(processedLines).not.toContain(750);
        expect(processedLines.length).toBeLessThan(250);
    });

    it('preserves list numbering state across folded source gaps', () => {
        const pipeline = new ProcessingPipeline(new PluginStateManager());
        const lines = createLongDocumentLines(300);
        lines[9] = '(@first) First visible item';
        lines[149] = '(@hidden) Hidden folded item';
        lines[289] = '(@last) Last visible item';
        // The cursor is not at an item, as it would show its source.
        const view = createViewAtLine(lines.join('\n'), 10, 1);
        const firstVisible = view.state.doc.line(10);
        const lastVisible = view.state.doc.line(290);

        setVisibleRanges(view, firstVisible, lastVisible);

        const numberedWidgets = listDecorations(pipeline.process(view, settings))
            .map(({ from, spec }) => ({
                line: view.state.doc.lineAt(from).number,
                widget: spec.widget as { number?: number } | undefined
            }))
            .filter(entry => entry.widget?.number !== undefined);

        expect(numberedWidgets).toContainEqual(expect.objectContaining({ line: 10, widget: expect.objectContaining({ number: 1 }) }));
        expect(numberedWidgets).toContainEqual(expect.objectContaining({ line: 290, widget: expect.objectContaining({ number: 3 }) }));
        expect(numberedWidgets.some(entry => entry.line === 150)).toBe(false);
    });

    it('constrains decorations to the buffered viewport instead of the cursor line or full document', () => {
        const pipeline = new ProcessingPipeline(new PluginStateManager());

        const lines = createLongDocumentLines(1500);
        lines[0] = 'Cursor line with ^top^ syntax';
        lines[878] = 'Line 879 with ^outside-before^ syntax';
        lines[879] = 'Line 880 with ^buffer-start^ syntax';
        lines[899] = 'Line 900 with ^visible^ syntax';
        lines[919] = 'Line 920 with ^buffer-end^ syntax';
        lines[920] = 'Line 921 with ^outside-after^ syntax';
        const view = createViewAtLine(lines.join('\n'), 900, 1);

        const decoratedLines = listDecorations(pipeline.process(view, settings))
            .map(({ from }) => view.state.doc.lineAt(from).number);

        expect(decoratedLines).toContain(880);
        expect(decoratedLines).toContain(900);
        expect(decoratedLines).toContain(920);
        expect(decoratedLines).not.toContain(1);
        expect(decoratedLines).not.toContain(879);
        expect(decoratedLines).not.toContain(921);
    });

    it('keeps document-wide reference metadata while decorating only the viewport', () => {
        const pipeline = new ProcessingPipeline(new PluginStateManager());

        const lines = createLongDocumentLines(1500);
        lines[0] = '(@alpha) Alpha example outside the viewport';
        lines[899] = 'Reference to (@alpha) in the viewport';
        const view = createViewAtLine(lines.join('\n'), 900, 1);
        const renderStart = view.state.doc.line(880).from;
        const renderEnd = view.state.doc.line(920).to;

        const decorations = listDecorations(pipeline.process(view, settings));

        expect(decorations.some(({ spec }) =>
            (spec.widget as { number?: number } | undefined)?.number === 1)).toBe(true);
        expect(decorations.every(({ from, to }) =>
            from >= renderStart && to <= renderEnd
        )).toBe(true);
    });
});

function createLongDocumentView(lineCount: number, visibleLine: number, selectionLine = visibleLine): EditorView {
    return createViewAtLine(createLongDocumentLines(lineCount).join('\n'), visibleLine, selectionLine);
}

function createLongDocumentLines(lineCount: number): string[] {
    return Array.from({ length: lineCount }, (_value, index) => {
        const lineNumber = index + 1;
        if (lineNumber % 5 === 0) {
            return `A.  Ordered item ${lineNumber} with ^superscript^ and ~subscript~`;
        }
        if (lineNumber % 7 === 0) {
            return `- Unordered item ${lineNumber} with reference (@alpha)`;
        }
        return `Paragraph ${lineNumber} with enough text to resemble a real note`;
    });
}

function createViewAtLine(doc: string, visibleLine: number, selectionLine = visibleLine): EditorView {
    const view = new EditorView({
        state: EditorState.create({ doc })
    });
    const line = view.state.doc.line(visibleLine);
    const selection = view.state.doc.line(selectionLine);
    view.dispatch({ selection: { anchor: selection.from } });
    setVisibleRanges(view, line);
    return view;
}
