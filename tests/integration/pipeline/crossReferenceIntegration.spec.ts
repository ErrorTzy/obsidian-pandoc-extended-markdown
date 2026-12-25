import { EditorView } from '@codemirror/view';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { HashListProcessor } from '../../../src/live-preview/pipeline/structural/HashListProcessor';
import { FancyListProcessor } from '../../../src/live-preview/pipeline/structural/FancyListProcessor';
import { ExampleListProcessor } from '../../../src/live-preview/pipeline/structural/ExampleListProcessor';
import { ExampleReferenceProcessor } from '../../../src/live-preview/pipeline/inline/ExampleReferenceProcessor';
import { CustomLabelReferenceProcessor } from '../../../src/live-preview/pipeline/inline/CustomLabelReferenceProcessor';
import { PandocExtendedMarkdownSettings } from '../../../src/core/settings';
import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { createRenderedView, listWidgetNames } from '../../helpers/codemirror';

describe('Cross-references in lists (Pipeline)', () => {
    let view: EditorView;
    let pipeline: ProcessingPipeline;
    let stateManager: PluginStateManager;
    let settings: PandocExtendedMarkdownSettings;
    let container: HTMLElement;
    
    const updateView = (doc: string) => {
        if (view && view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
        view = createRenderedView(doc, { parent: container });
    };
    
    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        
        stateManager = new PluginStateManager();
        pipeline = new ProcessingPipeline(stateManager);
        
        settings = {
            enableAutoFormatting: true,
            enableListsWithoutPrecedingBlankline: true,
            enableCustomLabelLists: true,
            panelOrder: [],
            useNewPipeline: true
        } as PandocExtendedMarkdownSettings;
        
        // Register processors
        pipeline.registerStructuralProcessor(new HashListProcessor());
        pipeline.registerStructuralProcessor(new FancyListProcessor());
        pipeline.registerStructuralProcessor(new ExampleListProcessor());
        pipeline.registerInlineProcessor(new ExampleReferenceProcessor());
        pipeline.registerInlineProcessor(new CustomLabelReferenceProcessor());
    });
    
    afterEach(() => {
        if (view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
        stateManager.clearAllStates();
    });
    
    describe('Example references in lists', () => {
        it('should process example references in fancy lists', () => {
            const doc = '(@a) Example list item\nA.  crossref in fancy list (@a)';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            
            const widgets = listWidgetNames(decorations);
            
            // Check if we have the expected widgets
            expect(widgets).toContain('ExampleListMarkerWidget'); // For (@a)
            expect(widgets).toContain('FancyListMarkerWidget'); // For A.
            expect(widgets).toContain('ExampleReferenceWidget'); // For the reference (@a)
        });
        
        it('should process example references in hash lists', () => {
            const doc = '(@a) Example list item\n#. crossref in hash list (@a)';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('ExampleReferenceWidget');
        });
        
        it('should process example references in example lists', () => {
            const doc = '(@a) First example\n(@b) another example with ref (@a)';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('ExampleReferenceWidget');
        });
        
        it('should handle multiple references in same line', () => {
            const doc = '(@a) Example A\n(@b) Example B\n#. Item with (@a) and (@b)';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            // Should have multiple reference widgets
            const refCount = listWidgetNames(decorations)
                .filter(name => name === 'ExampleReferenceWidget').length;
            expect(refCount).toBe(2);
        });
    });
    
    describe('Custom label references in lists', () => {
        it('should process custom label references in fancy lists', () => {
            const doc = '{::P(#a)} First custom label\nA.  crossref in fancy list {::P(#a)}';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('CustomLabelReferenceWidget');
        });
        
        it('should process custom label references in hash lists', () => {
            const doc = '{::P(#a)} First custom label\n#. crossref in hash list {::P(#a)}';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('CustomLabelReferenceWidget');
        });
        
        it('should process custom label references in example lists', () => {
            const doc = '{::P(#a)} First custom label\n(@b) example list with ref {::P(#a)}';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('CustomLabelReferenceWidget');
        });
    });
    
    describe('Mixed references', () => {
        it('should handle both example and custom references in same list', () => {
            const doc = '(@ex1) Example 1\n{::P(#a)} Custom label\n#. Item with (@ex1) and {::P(#a)}';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('ExampleReferenceWidget');
            expect(listWidgetNames(decorations)).toContain('CustomLabelReferenceWidget');
        });
        
        it('should process mixed references in fancy lists', () => {
            const doc = '(@ex) Example\n{::Label} Label\nA.  List with (@ex) and {::Label}';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('ExampleReferenceWidget');
            expect(listWidgetNames(decorations)).toContain('CustomLabelReferenceWidget');
        });
        
        it('should handle complex nested content', () => {
            const doc = `(@a) First example
{::P(#a)} First custom label
#. Hash with (@a) reference
A.  Fancy with {::P(#a)} reference
i. Roman with both (@a) and {::P(#a)}`;
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            
            expect(decorations).toBeDefined();
            
            const widgets = listWidgetNames(decorations);
            expect(widgets).toContain('ExampleReferenceWidget');
            expect(widgets).toContain('CustomLabelReferenceWidget');
        });
    });
    
    describe('Edge cases', () => {
        it('should handle references to non-existent labels', () => {
            const doc = '#. List with (@nonexistent) reference';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            expect(decorations).toBeDefined();
            // Should not crash, but won't create reference widget
            expect(listWidgetNames(decorations)).not.toContain('ExampleReferenceWidget');
        });
        
        it('should handle malformed references', () => {
            const doc = '#. List with (@ malformed) and {@::bad}';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            expect(decorations).toBeDefined();
            // Should not crash on malformed references
        });
        
        it('should process references at line boundaries', () => {
            const doc = '(@test) Test\n(@ref)#. List starting with ref (@test)';
            updateView(doc);
            
            const decorations = pipeline.process(view, settings);
            expect(decorations).toBeDefined();
            expect(listWidgetNames(decorations)).toContain('ExampleReferenceWidget');
        });
    });
});
