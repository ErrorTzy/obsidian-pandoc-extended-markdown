import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { ProcessingPipeline } from '../../../../src/live-preview/pipeline/ProcessingPipeline';
import { FancyListProcessor } from '../../../../src/live-preview/pipeline/structural/FancyListProcessor';
import { ListContinuationProcessor } from '../../../../src/live-preview/pipeline/structural/ListContinuationProcessor';
import { DEFAULT_SETTINGS } from '../../../../src/core/settings';
import { PandocExtendedMarkdownSettings } from '../../../../src/shared/types/settingsTypes';
import { pluginStateManager } from '../../../../src/core/state/pluginStateManager';
import * as errorHandler from '../../../../src/shared/utils/errorHandler';
import { listDecorations } from '../../../helpers/codemirror';

describe('List Continuation Processing', () => {
    let pipeline: ProcessingPipeline;
    let settings: PandocExtendedMarkdownSettings;

    beforeEach(() => {
        // Create a basic settings object
        settings = { ...DEFAULT_SETTINGS };
        
        // Create the processing pipeline
        pipeline = new ProcessingPipeline(pluginStateManager, undefined, undefined);
        
        // Register processors
        pipeline.registerStructuralProcessor(new FancyListProcessor());
        pipeline.registerStructuralProcessor(new ListContinuationProcessor());
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should detect and decorate continuation lines in fancy lists', () => {
        const docText = `A.  First item
   with continuation
B.  Second item`;
        
        const view = new EditorView({ state: EditorState.create({ doc: docText }) });
        const decorArray = listDecorations(pipeline.process(view, settings));
        
        // Check that we have decorations for all three lines
        const lineDecorations = decorArray.filter(d => 
            d.spec.class?.includes('HyperMD-list-line')
        );
        
        // Should have decoration for line 1 (A. First item)
        const line1Decoration = lineDecorations.find(d => d.from === 0);
        expect(line1Decoration).toBeDefined();
        expect(line1Decoration?.spec.class).toContain('pem-list-line');
        
        // Should have decoration for line 2 (continuation)
        const line2Decoration = lineDecorations.find(d => d.from === 15);
        expect(line2Decoration).toBeDefined();
        expect(line2Decoration?.spec.class).toContain('HyperMD-list-line-nobullet');
        
        // Should have decoration for line 3 (B. Second item)
        const line3Decoration = lineDecorations.find(d => d.from === 36);
        expect(line3Decoration).toBeDefined();
        expect(line3Decoration?.spec.class).toContain('pem-list-line');
    });

    it('should not treat standard list item lines as continuations of previous fancy lists', () => {
        const docText = `A. First item
    a. Child item
    - Sibling list item`;

        const view = new EditorView({ state: EditorState.create({ doc: docText }) });
        const decorArray = listDecorations(pipeline.process(view, settings));

        const line3 = view.state.doc.line(3);
        const line3Decorations = decorArray.filter(d => d.from === line3.from);

        expect(line3Decorations.some(d =>
            d.spec.class?.includes('HyperMD-list-line-nobullet')
        )).toBe(false);
    });

    it('should not emit invalid decoration errors for tab-indented fancy list markers without trailing space', () => {
        const handleErrorSpy = jest.spyOn(errorHandler, 'handleError');

        const doc = [
            '1. some text',
            '\ta.  some text',
            '\tb.'
        ].join('\n');
        const view = new EditorView({
            state: EditorState.create({ doc, selection: { anchor: doc.length } })
        });

        pipeline.process(view, settings);

        expect(handleErrorSpy).not.toHaveBeenCalled();

        handleErrorSpy.mockRestore();
    });
});
