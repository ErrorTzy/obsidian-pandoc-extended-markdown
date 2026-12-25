import { EditorState } from '@codemirror/state';
import { detectCodeRegions, isRangeInCodeRegion } from '../../../src/live-preview/pipeline/utils/codeDetection';
import { SyntaxNode, syntaxNodes } from '../../helpers/codemirror';

const createState = (doc: string, nodes: SyntaxNode[]): EditorState =>
    EditorState.create({ doc, extensions: syntaxNodes(() => nodes) });

describe('Code region detection (syntax tree)', () => {
    it('detects fenced code blocks and inline code', () => {
        const content = [
            'Plain `code` inline',
            '',
            '```',
            'block',
            '```'
        ].join('\n');
        const inlineFrom = content.indexOf('`');
        const inlineTo = content.indexOf('`', inlineFrom + 1) + 1;
        const blockStart = content.indexOf('```');
        const blockEndFence = content.indexOf('```', blockStart + 3);
        const blockEnd = blockEndFence + 3;
        
        const state = createState(content, [
            { name: 'inline-code', from: inlineFrom, to: inlineTo },
            { name: 'HyperMD-codeblock-begin', from: blockStart, to: blockStart + 3 },
            { name: 'HyperMD-codeblock-end', from: blockEndFence, to: blockEnd }
        ]);
        
        const regions = detectCodeRegions(state.doc, state);
        const inlineRegion = regions.find(region => region.type === 'inline-code');
        const codeBlockRegion = regions.find(region => region.type === 'codeblock');
        
        expect(inlineRegion).toBeDefined();
        expect(codeBlockRegion).toBeDefined();
        expect(inlineRegion?.from).toBe(inlineFrom);
        expect(inlineRegion?.to).toBe(inlineTo);
        expect(codeBlockRegion!.from).toBeLessThanOrEqual(blockStart);
        expect(codeBlockRegion!.to).toBeGreaterThanOrEqual(blockEnd);
    });

    it('detects math regions when math nodes exist', () => {
        const content = 'Math $x^2$ inline.';
        const mathFrom = content.indexOf('$');
        const mathTo = content.lastIndexOf('$') + 1;
        
        const state = createState(content, [
            { name: 'math', from: mathFrom, to: mathTo }
        ]);
        
        const regions = detectCodeRegions(state.doc, state);
        const mathRegion = regions.find(region => region.type === 'math');
        
        expect(mathRegion).toBeDefined();
        expect(mathRegion?.from).toBe(mathFrom);
        expect(mathRegion?.to).toBe(mathTo);
    });

    it('does not also classify math block nodes as code blocks', () => {
        const content = [
            '$$',
            '\\tt{mathblock}',
            '$$'
        ].join('\n');

        const state = createState(content, [
            { name: 'HyperMD-mathblock', from: 0, to: content.length }
        ]);

        const regions = detectCodeRegions(state.doc, state);

        expect(regions.some(region => region.type === 'math')).toBe(true);
        expect(regions.some(region => region.type === 'codeblock')).toBe(false);
    });

    it('marks ranges that overlap detected code regions', () => {
        const content = 'Plain `code` inline\n\n```\nblock\n```';
        const inlineFrom = content.indexOf('`');
        const inlineTo = content.indexOf('`', inlineFrom + 1) + 1;
        const blockStart = content.indexOf('```');
        const blockEndFence = content.indexOf('```', blockStart + 3);
        const blockEnd = blockEndFence + 3;
        
        const state = createState(content, [
            { name: 'inline-code', from: inlineFrom, to: inlineTo },
            { name: 'HyperMD-codeblock-begin', from: blockStart, to: blockStart + 3 },
            { name: 'HyperMD-codeblock-end', from: blockEndFence, to: blockEnd }
        ]);
        
        const regions = detectCodeRegions(state.doc, state);
        const inlineIndex = content.indexOf('code');
        const blockIndex = content.indexOf('block');
        const plainIndex = content.indexOf('Plain');
        
        expect(isRangeInCodeRegion(inlineIndex, inlineIndex + 4, regions)).toBe(true);
        expect(isRangeInCodeRegion(blockIndex, blockIndex + 5, regions)).toBe(true);
        expect(isRangeInCodeRegion(plainIndex, plainIndex + 5, regions)).toBe(false);
    });
});
