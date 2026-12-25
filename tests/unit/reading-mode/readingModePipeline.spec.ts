import { MarkdownPostProcessorContext } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { RenderedNumbering } from '../../../src/reading-mode/features/example-lists/exampleNumbering';
import { processFencedDivs } from '../../../src/reading-mode/features/fenced-divs/processor';
import { ReadingModePipeline } from '../../../src/reading-mode/pipeline/ReadingModePipeline';
import { processInlineTextNodes } from '../../../src/reading-mode/pipeline/inline/textReplacementEngine';
import {
    InlineTextMatch,
    InlineTextProcessor,
    ReadingModeContext,
    ReadingModeProcessor
} from '../../../src/reading-mode/pipeline/types';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { ProcessorConfig, createProcessorConfig } from '../../../src/shared/types/processorConfig';

describe('reading mode pipeline', () => {
    const docPath = 'reading-mode-pipeline.md';

    const createPostProcessorContext = (text: string): MarkdownPostProcessorContext => ({
        sourcePath: docPath,
        docId: 'test',
        frontmatter: null,
        addChild: jest.fn(),
        getSectionInfo: jest.fn(() => ({
            text,
            lineStart: 0,
            lineEnd: text.split('\n').length - 1
        }))
    } as unknown as MarkdownPostProcessorContext);

    const createConfig = (overrides: Partial<ProcessorConfig> = {}): ProcessorConfig => createProcessorConfig({}, {
        enableListsWithoutPrecedingBlankline: true,
        enableHashAutoNumber: true,
        enableFancyLists: true,
        enableExampleLists: true,
        enableDefinitionLists: true,
        enableFencedDivs: true,
        enableSuperscript: true,
        enableSubscript: true,
        enableCustomLabelLists: false,
        enableUnorderedListMarkerStyles: true,
        ...overrides
    });

    const createReadingContext = (element: HTMLElement): ReadingModeContext => ({
        element,
        postProcessorContext: createPostProcessorContext(element.textContent || ''),
        section: null,
        sectionInfo: null,
        sourcePath: docPath,
        config: createConfig(),
        examples: new RenderedNumbering(docPath),
        counters: pluginStateManager.getDocumentCounters(docPath),
        validationLines: []
    });

    afterEach(() => {
        pluginStateManager.clearAllStates();
        document.body.innerHTML = '';
    });

    it('does not read the text of deeply nested lists again for each level', () => {
        const countReads = (depth: number): number => {
            const element = document.createElement('div');
            let parent: HTMLElement = element;
            for (let level = 0; level < depth; level++) {
                const item = document.createElement('li');
                item.append(`(@) item ${level}`);
                const list = document.createElement('ul');
                list.append(item);
                parent.append(list);
                parent = item;
            }
            const read = jest.spyOn(Node.prototype, 'textContent', 'get');
            processFencedDivs(element, docPath, createConfig());
            const reads = read.mock.calls.length;
            read.mockRestore();
            pluginStateManager.clearAllStates();
            return reads;
        };

        // Twice as many levels need about twice as many reads, and not four times.
        expect(countReads(240) / countReads(120)).toBeLessThan(3.2);
    });

    it('runs processors in priority order', () => {
        const order: string[] = [];
        const pipeline = new ReadingModePipeline();

        pipeline.registerProcessor(createProcessor('late', 20, order));
        pipeline.registerProcessor(createProcessor('early', 10, order));

        pipeline.process(createReadingContext(document.createElement('div')));

        expect(order).toEqual(['early', 'late']);
    });

    it('skips disabled processors', () => {
        const order: string[] = [];
        const pipeline = new ReadingModePipeline();

        pipeline.registerProcessor({
            ...createProcessor('disabled', 10, order),
            isEnabled: () => false
        });
        pipeline.registerProcessor(createProcessor('enabled', 20, order));

        pipeline.process(createReadingContext(document.createElement('div')));

        expect(order).toEqual(['enabled']);
    });

    it('does not run inline processors inside code, pre, or processed spans', () => {
        const element = document.createElement('div');
        element.innerHTML = [
            '<p>target</p>',
            '<p><code>target</code></p>',
            '<pre>target</pre>',
            '<h2>target</h2>',
            '<p><span class="pem-example-reference">target</span></p>'
        ].join('');

        processInlineTextNodes(
            element,
            createReadingContext(element),
            [new LiteralInlineProcessor('target', 'hit', 1)]
        );

        expect(element.querySelectorAll('p > .hit, h2 > .hit')).toHaveLength(2);
        expect(element.querySelectorAll('.hit')).toHaveLength(2);
        expect(element.querySelector('code')?.textContent).toBe('target');
        expect(element.querySelector('pre')?.textContent).toBe('target');
        expect(element.querySelector('.pem-example-reference')?.textContent).toBe('target');
    });

    it('resolves overlapping inline matches by position and priority', () => {
        const element = document.createElement('div');
        element.textContent = 'abcd';

        processInlineTextNodes(
            element,
            createReadingContext(element),
            [
                new RangeInlineProcessor('wide', 0, 3, 10),
                new RangeInlineProcessor('narrow', 1, 2, 20),
                new RangeInlineProcessor('tail', 3, 4, 30)
            ]
        );

        expect(element.textContent).toBe('[wide][tail]');
    });

    it('does not duplicate inline replacements when processReadingMode runs twice', () => {
        const element = document.createElement('div');
        element.innerHTML = '<p>H~2~O and x^2^</p>';
        const config = createConfig({
            enableHashAutoNumber: false,
            enableFancyLists: false,
            enableExampleLists: false,
            enableDefinitionLists: false,
            enableFencedDivs: false,
            enableUnorderedListMarkerStyles: false
        });
        const context = createPostProcessorContext('H~2~O and x^2^');

        processReadingMode(element, context, config);
        processReadingMode(element, context, config);

        expect(element.querySelectorAll('sub.pem-subscript')).toHaveLength(1);
        expect(element.querySelectorAll('sup.pem-superscript')).toHaveLength(1);
        expect(element.textContent).toBe('H2O and x2');
    });

    it('renders custom labels when lists_without_preceding_blankline is disabled', () => {
        const element = document.createElement('div');
        element.innerHTML = '<p>{::P} Premise.</p><p>Therefore {::P}.</p>';
        const context = createPostProcessorContext('{::P} Premise.\n\nTherefore {::P}.');

        processReadingMode(element, context, createConfig({
            enableListsWithoutPrecedingBlankline: false,
            enableCustomLabelLists: true
        }));

        expect(element.querySelector('.pem-list-marker')?.textContent).toBe('(P)');
        expect(element.querySelector('.pem-custom-label-reference-processed')?.textContent).toBe('(P)');
        expect(element.textContent).not.toContain('{::P}');
    });

    it('leaves custom labels raw when custom label lists are disabled', () => {
        const element = document.createElement('div');
        element.innerHTML = '<p>{::P} Premise.</p><p>Therefore {::P}.</p>';
        const context = createPostProcessorContext('{::P} Premise.\n\nTherefore {::P}.');

        processReadingMode(element, context, createConfig({
            enableListsWithoutPrecedingBlankline: false,
            enableCustomLabelLists: false
        }));

        expect(element.querySelector('.pem-list-marker')).toBeNull();
        expect(element.querySelector('.pem-custom-label-reference-processed')).toBeNull();
        expect(element.textContent).toContain('{::P}');
    });

    it.each([
        ['See (@a) and\nmore', 'See (1) and\nmore'],
        ['Text {::A} here\nmore', 'Text {::A} here\nmore'],
        ['*text*\nA. one\nB. two', '<em>text</em>A. one\nB. two']
    ])('adds no line breaks to a paragraph if Obsidian does not show them: %j', (source, html) => {
        const element = document.createElement('div');
        element.innerHTML = `<p>${html.replace('(1)', '(@a)')}</p>`;

        processReadingMode(element, createPostProcessorContext(`${source}\n\n(@a) example`), createConfig({
            strictLineBreaks: true,
            enableListsWithoutPrecedingBlankline: false,
            enableCustomLabelLists: true
        }));

        expect(element.innerHTML.replace(/<\/?span[^>]*>/g, '')).toBe(`<p>${html}</p>`);
    });
});

function createProcessor(
    name: string,
    priority: number,
    order: string[]
): ReadingModeProcessor {
    return {
        name,
        priority,
        phase: 'block',
        process: () => order.push(name)
    };
}

class LiteralInlineProcessor implements InlineTextProcessor {
    name = 'literal';
    phase = 'inline' as const;
    priority: number;

    constructor(
        private readonly literal: string,
        private readonly className: string,
        priority: number
    ) {
        this.priority = priority;
    }

    findMatches(text: string): InlineTextMatch[] {
        const start = text.indexOf(this.literal);
        return start >= 0
            ? [{ start, end: start + this.literal.length, type: this.name }]
            : [];
    }

    createReplacement(): Node {
        const span = document.createElement('span');
        span.className = this.className;
        span.textContent = this.literal;
        return span;
    }

    process(): void {
        return;
    }
}

class RangeInlineProcessor implements InlineTextProcessor {
    name: string;
    phase = 'inline' as const;
    priority: number;

    constructor(
        name: string,
        private readonly start: number,
        private readonly end: number,
        priority: number
    ) {
        this.name = name;
        this.priority = priority;
    }

    findMatches(): InlineTextMatch[] {
        return [{ start: this.start, end: this.end, type: this.name }];
    }

    createReplacement(): Node {
        return document.createTextNode(`[${this.name}]`);
    }

    process(): void {
        return;
    }
}
