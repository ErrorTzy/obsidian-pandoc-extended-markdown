import { EditorView } from '@codemirror/view';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { createRenderedView, FoundDecoration, listDecorations } from '../../helpers/codemirror';

describe('Widget Editability', () => {
    let pipeline: ProcessingPipeline;
    let view: EditorView;
    
    beforeEach(() => {
        pipeline = new ProcessingPipeline(new PluginStateManager());
    });
    
    afterEach(() => {
        view.destroy();
    });
    
    const findWidgetDecorations = (text: string): FoundDecoration[] => {
        view = createRenderedView(text);
        return listDecorations(pipeline.process(view, normalizeSettings({})))
            .filter(({ spec }) => spec.widget);
    };
    
    const testCases = [
        'A.  First item',
        '#. Hash list item',
        '(@example) Example list',
        '{::LABEL} Custom label list',
        'Term\n: Definition item'
    ];
    
    it.each(testCases)('should not set contenteditable="false" on widget elements of %j', text => {
        const decorations = findWidgetDecorations(text);
        
        expect(decorations).toHaveLength(1);
        decorations.forEach(({ spec: { widget } }) => {
            const element = widget!.toDOM(view);
            
            expect(element.contentEditable).not.toBe('false');
            expect(element.getAttribute('contenteditable')).not.toBe('false');
            // The editor has to handle clicks on widgets.
            expect(widget!.ignoreEvent(new MouseEvent('mousedown'))).toBe(false);
        });
    });
    
    it.each(testCases)('should use inclusive: false for the Decoration.replace calls of %j', text => {
        const decorations = findWidgetDecorations(text);
        
        expect(decorations).toHaveLength(1);
        decorations.forEach(({ spec }) => expect(spec.inclusive).toBe(false));
    });
});
