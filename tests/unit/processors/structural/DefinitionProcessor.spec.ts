import { EditorView } from '@codemirror/view';
import { EditorState, EditorSelection } from '@codemirror/state';
import { DefinitionProcessor } from '../../../../src/live-preview/pipeline/structural/DefinitionProcessor';
import { ProcessingContext } from '../../../../src/live-preview/pipeline/types';
import { PandocExtendedMarkdownSettings } from '../../../../src/core/settings';
import { PlaceholderContext } from '../../../../src/shared/utils/placeholderProcessor';
import { createRenderedView } from '../../../helpers/codemirror';

describe('DefinitionProcessor', () => {
    let processor: DefinitionProcessor;
    let view: EditorView;
    let context: ProcessingContext;
    let container: HTMLElement;
    
    const createContext = (doc: string, settings?: Partial<PandocExtendedMarkdownSettings>): ProcessingContext => {
        if (view && view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
        
        view = createRenderedView(doc, {
            parent: container,
            extensions: EditorState.allowMultipleSelections.of(true)
        });
        
        return {
            document: view.state.doc,
            view,
            settings: {
                enableListsWithoutPrecedingBlankline: true,
                ...settings
            } as PandocExtendedMarkdownSettings,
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
            }
        };
    };
    
    beforeEach(() => {
        processor = new DefinitionProcessor();
        container = document.createElement('div');
        document.body.appendChild(container);
    });
    
    afterEach(() => {
        if (view && view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
    });
    
    describe('canProcess', () => {
        it('should return true for definition items with colon', () => {
            context = createContext(': Definition item');
            const line = context.document.line(1);
            expect(processor.canProcess(line, context)).toBe(true);
        });
        
        it('should return true for definition items with tilde', () => {
            context = createContext('~ Another definition');
            const line = context.document.line(1);
            expect(processor.canProcess(line, context)).toBe(true);
        });
        
        it('should return true for indented definition items', () => {
            context = createContext('  : Indented definition');
            const line = context.document.line(1);
            expect(processor.canProcess(line, context)).toBe(true);
        });
        
        it('should return true for definition terms', () => {
            context = createContext('Term\n: Definition');
            const line = context.document.line(1);
            expect(processor.canProcess(line, context)).toBe(true);
        });

        it('should not treat marker-only fenced div content as a definition item', () => {
            context = createContext('::: title\n: text\n:::');
            context.fencedDivStack = [{
                classes: ['title'],
                openingLine: 1
            }];

            const line = context.document.line(2);

            expect(processor.canProcess(line, context)).toBe(false);
        });

        it('should still process definition lists inside fenced div content when a term is present', () => {
            context = createContext('::: title\nTerm\n: Definition\n:::');
            context.fencedDivStack = [{
                classes: ['title'],
                openingLine: 1
            }];

            const termLine = context.document.line(2);
            const definitionLine = context.document.line(3);

            expect(processor.canProcess(termLine, context)).toBe(true);
            expect(processor.canProcess(definitionLine, context)).toBe(true);
        });
        
        it('should return true for terms with blank line before definition', () => {
            context = createContext('Term\n\n: Definition');
            const line = context.document.line(1);
            expect(processor.canProcess(line, context)).toBe(true);
        });
        
        it('should return false for regular text', () => {
            context = createContext('Regular text');
            const line = context.document.line(1);
            expect(processor.canProcess(line, context)).toBe(false);
        });
        
        it('should return true for indented content after definition', () => {
            context = createContext(': Definition\n    Indented content');
            context.definitionState.lastWasItem = true;
            const line = context.document.line(2);
            expect(processor.canProcess(line, context)).toBe(true);
        });
    });
    
    describe('process', () => {
        describe('definition items', () => {
            it('should create bullet widget for colon marker', () => {
                context = createContext(': Definition item');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                const widgetDecoration = result.decorations.find(item =>
                    item.decoration.spec?.widget?.constructor.name === 'DefinitionBulletWidget'
                );
                
                expect(widgetDecoration).toBeDefined();
                expect(widgetDecoration?.from).toBe(0);
                expect(widgetDecoration?.to).toBe(2); // ": "
            });
            
            it('should create bullet widget for tilde marker', () => {
                context = createContext('~ Definition item');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                const widgetDecoration = result.decorations.find(item =>
                    item.decoration.spec?.widget?.constructor.name === 'DefinitionBulletWidget'
                );
                
                expect(widgetDecoration).toBeDefined();
            });
            
            it('should create content region for inline processing', () => {
                context = createContext(': Definition with (@ref)');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                
                expect(result.contentRegion).toBeDefined();
                expect(result.contentRegion?.from).toBe(2); // After ": "
                expect(result.contentRegion?.to).toBe(24); // End of line
                expect(result.contentRegion?.type).toBe('definition-content');
                expect(result.contentRegion?.parentStructure).toBe('definition');
            });
            
            it('should not replace marker when cursor is inside it', () => {
                context = createContext(': Definition');
                view.dispatch({ selection: EditorSelection.cursor(1) }); // Cursor in marker
                context.view = view; // Update context with new view state
                
                const line = context.document.line(1);
                const result = processor.process(line, context);
                const cursorDecoration = result.decorations.find(item =>
                    item.decoration.spec?.class === 'cm-pem-definition-marker-cursor'
                );
                
                // When cursor is in marker, we create a mark decoration instead of replace
                expect(cursorDecoration).toBeDefined();
            });

            it('should not replace marker when any selection range includes it', () => {
                context = createContext(': Definition');
                view.dispatch({
                    selection: EditorSelection.create([
                        EditorSelection.range(0, 2),
                        EditorSelection.cursor(8)
                    ], 1)
                });
                context.view = view;

                const line = context.document.line(1);
                const result = processor.process(line, context);
                const cursorDecoration = result.decorations.find(item =>
                    item.decoration.spec?.class === 'cm-pem-definition-marker-cursor'
                );

                expect(cursorDecoration).toBeDefined();
            });
            
            it('should update definition state', () => {
                context = createContext(': Definition');
                const line = context.document.line(1);
                processor.process(line, context);
                
                expect(context.definitionState.lastWasItem).toBe(true);
                expect(context.definitionState.pendingBlankLine).toBe(false);
            });

            it('should decorate nested definition items as structural list lines at the source depth', () => {
                context = createContext('Term\n: Parent\n    : Nested definition');
                const line = context.document.line(3);
                const result = processor.process(line, context);
                const lineDecoration = result.decorations.find(item => item.from === line.from && item.to === line.from);
                const lineClass = lineDecoration?.decoration.spec?.class ?? '';

                expect(lineClass).toContain('cm-pem-definition-paragraph');
                expect(lineClass).toContain('HyperMD-list-line');
                expect(lineClass).toContain('HyperMD-list-line-2');
                expect(lineClass).toContain('pem-list-line');
            });
            
            it('should skip processing when Pandoc list validation marks a line invalid', () => {
                context = createContext(': Definition', { enableListsWithoutPrecedingBlankline: false });
                context.invalidLines.add(1);
                
                const line = context.document.line(1);
                const result = processor.process(line, context);
                
                expect(result.decorations).toHaveLength(0);
                expect(result.contentRegion).toBeUndefined();
            });
        });
        
        describe('definition terms', () => {
            it('should mark term line with strong style', () => {
                context = createContext('Term\n: Definition');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                const termDecoration = result.decorations.find(item =>
                    item.decoration.spec?.class?.includes('cm-strong')
                );
                
                expect(termDecoration).toBeDefined();
                expect(termDecoration?.from).toBe(0);
                expect(termDecoration?.to).toBe(4); // "Term"
                expect(termDecoration?.decoration.spec?.class).toContain('cm-strong');
                expect(termDecoration?.decoration.spec?.class).toContain('cm-pem-definition-term');
            });
            
            it('should handle terms with blank line before definition', () => {
                context = createContext('Term\n\n: Definition');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                const termDecoration = result.decorations.find(item =>
                    item.decoration.spec?.class?.includes('cm-pem-definition-term')
                );
                
                expect(termDecoration).toBeDefined();
            });

            it('does not decorate a term whose definition marker is invalid in Pandoc', () => {
                context = createContext('Term one\nterm two\n: Definition');
                context.invalidLines.add(3);
                const line = context.document.line(2);

                expect(processor.canProcess(line, context)).toBe(false);
                expect(processor.process(line, context).decorations).toHaveLength(0);
            });
            
            it('should mark the term as content, as it can have inline syntax', () => {
                context = createContext('Term\n: Definition');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                
                expect(result.contentRegion).toMatchObject({ from: 0, to: 4, type: 'definition-content' });
            });
            
            it('should set skipFurtherProcessing', () => {
                context = createContext('Term\n: Definition');
                const line = context.document.line(1);
                const result = processor.process(line, context);
                
                expect(result.skipFurtherProcessing).toBe(true);
            });
        });
        
        describe('indented content', () => {
            it('should mark indented content with paragraph style', () => {
                context = createContext(': Definition\n    Indented paragraph');
                context.definitionState.lastWasItem = true;
                
                const line = context.document.line(2);
                const result = processor.process(line, context);
                
                expect(result.decorations).toHaveLength(1);
                expect(result.decorations[0].decoration.spec?.class).toContain('cm-pem-definition-paragraph');
            });
            
            it('should create content region for indented content', () => {
                context = createContext(': Definition\n    Indented with (@ref)');
                context.definitionState.lastWasItem = true;
                
                const line = context.document.line(2);
                const result = processor.process(line, context);
                
                expect(result.contentRegion).toBeDefined();
                expect(result.contentRegion?.type).toBe('definition-content');
                expect(result.contentRegion?.parentStructure).toBe('definition');
            });
            
            it('should handle pending blank line state', () => {
                context = createContext(': Definition\n\n    Indented content');
                context.definitionState.pendingBlankLine = true;
                
                const line = context.document.line(3);
                const result = processor.process(line, context);
                
                expect(result.decorations).toHaveLength(1);
                expect(result.contentRegion).toBeDefined();
            });
        });
    });
    
    describe('priority', () => {
        it('should have correct priority', () => {
            expect(processor.priority).toBe(20);
        });
    });
    
    describe('name', () => {
        it('should have correct name', () => {
            expect(processor.name).toBe('definition-list');
        });
    });
});
