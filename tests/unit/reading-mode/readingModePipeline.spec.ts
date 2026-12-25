import { MarkdownPostProcessorContext } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { createReadingModeContext } from '../../../src/reading-mode/pipeline/context';
import { InlineSyntax, replaceInlineSyntax } from '../../../src/reading-mode/pipeline/inline/inlineReplacement';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { ProcessorConfig, createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { createApp } from './tables/fakePreview';

describe('reading mode pipeline', () => {
    const docPath = 'reading-mode-pipeline.md';

    const createPostProcessorContext = (
        text: string,
        lineEnd = text.split('\n').length - 1
    ): MarkdownPostProcessorContext => ({
        sourcePath: docPath,
        docId: 'test',
        frontmatter: null,
        addChild: jest.fn(),
        getSectionInfo: () => ({ text, lineStart: 0, lineEnd })
    } as unknown as MarkdownPostProcessorContext);

    const createConfig = (overrides: Partial<ProcessorConfig> = {}): ProcessorConfig => createProcessorConfig({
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

    afterEach(() => {
        pluginStateManager.clearAllStates();
        document.body.innerHTML = '';
    });

    /** Syntax at the given position, which is shown as its name. */
    const createSyntax = (name: string, find: (text: string) => [start: number, end: number]): InlineSyntax => ({
        isEnabled: () => true,
        findMatches: ({ text }) => {
            const [start, end] = find(text);
            return start < 0 ? [] : [{ start, end, createNode: () => document.createTextNode(`[${name}]`) }];
        }
    });
    const replace = (html: string, ...syntaxes: InlineSyntax[]): string => {
        const element = document.createElement('div');
        element.innerHTML = html;
        replaceInlineSyntax(
            createReadingModeContext(createApp(), element, createPostProcessorContext(''), createConfig()), syntaxes);
        return element.innerHTML;
    };

    it('does not replace syntax in code or in what this plugin shows', () => {
        const skipped = '<p><code>x</code></p><pre>x</pre><p><span class="pem-example-reference">x</span></p>';
        const syntax = createSyntax('hit', text => [text.indexOf('x'), text.indexOf('x') + 1]);
        expect(replace(`<p>x</p><h2>a x</h2>${skipped}`, syntax)).toBe(`<p>[hit]</p><h2>a [hit]</h2>${skipped}`);
    });

    it('leaves out matches which overlap an earlier one', () => {
        expect(replace(
            'abcd',
            createSyntax('narrow', () => [1, 2]),
            createSyntax('tail', () => [3, 4]),
            createSyntax('wide', () => [0, 3])
        )).toBe('[wide][tail]');
    });

    it('takes the first syntax of those at the same place', () => {
        expect(replace('abcd', createSyntax('first', () => [1, 2]), createSyntax('second', () => [1, 4])))
            .toBe('a[first]cd');
    });

    it('skips syntax which is disabled', () => {
        expect(replace('abcd', { ...createSyntax('x', () => [0, 1]), isEnabled: () => false })).toBe('abcd');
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

        processReadingMode(element, context, config, createApp());
        processReadingMode(element, context, config, createApp());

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
        }), createApp());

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
        }), createApp());

        expect(element.querySelector('.pem-list-marker')).toBeNull();
        expect(element.querySelector('.pem-custom-label-reference-processed')).toBeNull();
        expect(element.textContent).toContain('{::P}');
    });

    it.each([
        ['See (@a) and\nmore', 'See (1) and\nmore'],
        ['Text {::A} here\nmore', 'Text {::A} here\nmore'],
        ['*text*\nA. one\nB. two', '<em>text</em>\nA. one\nB. two']
    ])('adds no line breaks to a paragraph if Obsidian does not show them: %j', (source, html) => {
        const element = document.createElement('div');
        element.innerHTML = `<p>${html.replace('(1)', '(@a)')}</p>`;

        processReadingMode(element, createPostProcessorContext(`${source}\n\n(@a) example`, source.split('\n').length - 1), createConfig({
            enableListsWithoutPrecedingBlankline: false,
            enableCustomLabelLists: true
        }), createApp());

        expect(element.innerHTML.replace(/<\/?span[^>]*>/g, '')).toBe(`<p>${html}</p>`);
    });
});
