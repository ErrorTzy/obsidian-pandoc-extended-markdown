import { DecorationSet } from '@codemirror/view';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { PandocExtendedMarkdownSettings, DEFAULT_SETTINGS } from '../../../src/core/settings';
import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { ExampleReferenceProcessor } from '../../../src/live-preview/pipeline/inline/ExampleReferenceProcessor';
import { CustomLabelReferenceProcessor } from '../../../src/live-preview/pipeline/inline/CustomLabelReferenceProcessor';
import { CustomLabelProcessor } from '../../../src/live-preview/pipeline/structural/CustomLabelProcessor';
import { ExampleListProcessor } from '../../../src/live-preview/pipeline/structural/ExampleListProcessor';
import { createRenderedView, listDecorations, SyntaxNode, syntaxNodes } from '../../helpers/codemirror';

function findCodeNodes(text: string): SyntaxNode[] {
    const codeBlocks = findRegions(text, /```[\s\S]*?```/g, 'FencedCode');
    const inlineBlocks = findRegions(text, /`[^`\n]+`/g, 'InlineCode', codeBlocks);
    return [...codeBlocks, ...inlineBlocks];
}

function findRegions(
    text: string, 
    regex: RegExp, 
    nodeName: string, 
    exclude: SyntaxNode[] = []
): SyntaxNode[] {
    const regions: SyntaxNode[] = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
        const from = match.index ?? 0;
        const to = from + match[0].length;
        if (exclude.some(region => from >= region.from && to <= region.to)) {
            continue;
        }
        regions.push({ from, to, name: nodeName });
    }
    return regions;
}

describe('Code Block and Inline Code Skipping', () => {
    let pipeline: ProcessingPipeline;
    let stateManager: PluginStateManager;
    let settings: PandocExtendedMarkdownSettings;

    const decorate = (text: string): DecorationSet => pipeline.process(
        createRenderedView(text, { extensions: syntaxNodes(findCodeNodes) }),
        settings
    );

    beforeEach(() => {
        stateManager = new PluginStateManager();
        settings = { ...DEFAULT_SETTINGS };
        settings.enableCustomLabelLists = true;
        pipeline = new ProcessingPipeline(stateManager);
        
        // Register structural processors for list types
        pipeline.registerStructuralProcessor(new CustomLabelProcessor());
        pipeline.registerStructuralProcessor(new ExampleListProcessor());
        
        // Register inline processors that should NOT process content in code blocks
        pipeline.registerInlineProcessor(new ExampleReferenceProcessor());
        pipeline.registerInlineProcessor(new CustomLabelReferenceProcessor());
    });

    describe('Code blocks should not be processed', () => {
        it('should not process example references in code blocks', () => {
            const decorations = decorate(`\`\`\`
(@a) XXX

Reference to (@a)
\`\`\``);
            
            // The decorations should be empty since everything is in a code block
            // and no inline processors should have run
            expect(decorations.size).toBe(0);
        });

        it('should not process custom label references in code blocks', () => {
            const decorations = decorate(`\`\`\`
{::label} content

Reference to {::label}
\`\`\``);
            
            // The decorations should be empty since everything is in a code block
            expect(decorations.size).toBe(0);
        });
    });

    describe('Inline code should not be processed', () => {
        it('should not process example references in inline code', () => {
            const decorations = decorate('This is inline code `(@a)` that should not be processed');
            
            // The decorations should be empty since the reference is in inline code
            expect(decorations.size).toBe(0);
        });

        it('should not process custom label references in inline code', () => {
            const decorations = decorate('This is inline code `{::label}` that should not be processed');
            
            // The decorations should be empty since the reference is in inline code
            expect(decorations.size).toBe(0);
        });
    });

    describe('Normal content should still be processed', () => {
        it('should process example references outside code blocks', () => {
            const decorations = decorate(`(@a) Example list item

Normal text with reference (@a) here`);
            
            // Should have decorations for the reference outside code
            expect(decorations.size).toBeGreaterThan(0);
        });

        it('should process custom label references outside code blocks', () => {
            const decorations = decorate(`{::label} Custom label list

Normal text with reference {::label} here`);
            
            // Should have decorations for the reference outside code
            expect(decorations.size).toBeGreaterThan(0);
        });
    });

    describe('References adjacent to inline code', () => {
        it('should process references that are next to inline code', () => {
            const decorations = decorate(`{::P(#a)} First item (P1)
{::P(#a),(#b)} Second item (P1,2)

Reference to {::P(#a)}=\`(P1)\` and {::(#b)}=\`(2)\`.`);
            
            // The references {::P(#a)} and {::(#b)} should be processed
            // even though they're next to inline code
            expect(decorations.size).toBeGreaterThan(0);
        });

        it('should process references in lists with inline code', () => {
            const decorations = decorate(`{::P(#a)} First item (P1)
{::P(#a),(#b)} Second item (P1,2)

- Reference to {::P(#a)}=\`(P1)\` and {::(#b)}=\`(2)\`.
1. Reference to {::P(#a)}=\`(P1)\` and {::(#b)}=\`(2)\`.`);
            
            // All references should be processed
            expect(decorations.size).toBeGreaterThan(0);
        });
    });

    describe('Mixed content', () => {
        it('should skip code blocks but process other content', () => {
            const text = `(@a) Example list item

\`\`\`
(@b) This should not be processed
\`\`\`

Normal text with reference (@a) here
And inline code \`(@c)\` should not be processed`;
            const decorations = decorate(text);
            
            // Should have decorations only for (@a) references outside code
            // Should NOT have decorations for (@b) in code block or (@c) in inline code
            
            // Check that decorations exist (for the valid references)
            expect(decorations.size).toBeGreaterThan(0);
            
            const code = findCodeNodes(text);
            expect(listDecorations(decorations).filter(({ from, to }) =>
                code.some(node => from < node.to && to > node.from))).toEqual([]);
        });
    });
});
