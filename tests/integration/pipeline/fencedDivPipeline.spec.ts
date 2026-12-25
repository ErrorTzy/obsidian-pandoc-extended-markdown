import { EditorView } from '@codemirror/view';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { FencedDivProcessor } from '../../../src/live-preview/pipeline/structural/FencedDivProcessor';
import { DefinitionProcessor } from '../../../src/live-preview/pipeline/structural/DefinitionProcessor';
import { FencedDivReferenceProcessor } from '../../../src/live-preview/pipeline/inline/FencedDivReferenceProcessor';
import { PandocExtendedMarkdownSettings } from '../../../src/core/settings';
import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { createRenderedView, listDecorations, listWidgetNames, listWidgets } from '../../helpers/codemirror';

const pandocRejectedShortcutOpenings: Array<[string, string]> = [
    ['example_2', ':::example_2 {.attr}'],
    ['example_4', ':::example_4 {#id4}'],
    ['example_6', ':::{.attr} example_6'],
    ['example_7', '::: {example_7, .attr}']
];

const pandocRejectedShortcutDocuments: Array<[string, string]> = pandocRejectedShortcutOpenings.flatMap(
    ([name, opening]) => [
        [`${name} block`, `${opening}\n${name} content\n:::`],
        [`${name} text on opener`, `${opening} ${name} content\n:::`],
        [`${name} one-line div`, `${opening} ${name} content :::`]
    ]
);

const pandocValidFencedDivDocuments: Array<[string, string]> = [
    ['braced class and id', '::: {.attr #valid_attr}\ncontent\n:::\n\nsee @valid_attr.'],
    ['unspaced braced class and id', ':::{.attr #valid_unspaced}\ncontent\n:::\n\nsee @valid_unspaced.'],
    ['unbraced shortcut class', '::: validShortcut\ncontent\n:::'],
    ['unspaced unbraced shortcut class', ':::validShortcut\ncontent\n:::'],
    ['id-only braced attributes', '::: {#valid_id}\ncontent\n:::\n\nsee @valid_id.'],
    ['visual trailing colons', '::: {.attr #valid_visual} ::::::\ncontent\n:::\n\nsee @valid_visual.'],
    ['readable title after braced attributes', '::: {.attr #valid_title_after} explicit title after attributes\ncontent\n:::\n\nsee @valid_title_after.'],
    ['readable title before braced attributes', '::: explicit title before attributes {.attr #valid_title_before}\ncontent\n:::\n\nsee @valid_title_before.']
];

describe('fenced div live-preview pipeline', () => {
    let view: EditorView;
    let container: HTMLElement;
    let pipeline: ProcessingPipeline;
    let settings: PandocExtendedMarkdownSettings;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        view = createRenderedView('', { parent: container });
        pipeline = new ProcessingPipeline(new PluginStateManager());
        pipeline.registerStructuralProcessor(new FencedDivProcessor());
        pipeline.registerStructuralProcessor(new DefinitionProcessor());
        pipeline.registerInlineProcessor(new FencedDivReferenceProcessor());
        settings = {
            enableListsWithoutPrecedingBlankline: true,
            autoRenumberLists: false,
            enableFencedDivs: true,
            enableListPanel: true,
            panelOrder: [],
            unorderedListMarkerOrder: ['-', '+', '*'],
            orderedListMarkerOrder: ['decimal-dot']
        } as PandocExtendedMarkdownSettings;
    });

    afterEach(() => {
        if (view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
    });

    const updateView = (doc: string): void => {
        if (view.dom?.parentNode) {
            view.dom.parentNode.removeChild(view.dom);
        }
        view = createRenderedView(doc, { parent: container });
    };

    const getWidgetNames = (): string[] => listWidgetNames(pipeline.process(view, settings));

    const getLineClasses = (): string[] =>
        listDecorations(pipeline.process(view, settings)).flatMap(({ spec }) => spec.class || []);

    it('renders Pandoc fenced div blocks and known @id citations', () => {
        updateView('::: {.theorem #thm:label}\ncontent\n:::\n\nsee @thm:label.');

        const widgetNames = getWidgetNames();

        expect(widgetNames).toContain('FencedDivHeaderWidget');
        expect(widgetNames).toContain('FencedDivClosingWidget');
        expect(widgetNames).toContain('FencedDivReferenceWidget');
    });

    it('numbers divs along with those in quotes and lists, like Pandoc', () => {
        updateView([
            '> ::: {.theorem #a title="Theorem &"}', '> a', '> :::', '',
            '::: {.theorem #b title="Theorem &"}', 'b', ':::', '',
            '::: {.theorem #b title="Theorem &"}', 'c', ':::', '',
            'see @a and @b.'
        ].join('\n'));

        expect(listWidgets(pipeline.process(view, settings))
            .map(widget => widget.toDOM(view).textContent)
            .filter(text => text?.startsWith('Theorem'))).toEqual([
            'Theorem 2', 'Theorem 3', 'Theorem 1', 'Theorem 2'
        ]);
    });

    it('renders readable shorthand blocks and known @id citations when readable shorthand is enabled', () => {
        updateView('::: Theorem #thm data=1\ncontent\n:::\n\nsee @thm.');

        const widgetNames = getWidgetNames();

        expect(widgetNames).toContain('FencedDivHeaderWidget');
        expect(widgetNames).toContain('FencedDivClosingWidget');
        expect(widgetNames).toContain('FencedDivReferenceWidget');
    });

    it('leaves readable shorthand unrendered when readable shorthand is disabled', () => {
        settings.enableReadableFencedDivSyntax = false;
        updateView('::: Theorem #thm data=1\ncontent\n:::\n\nsee @thm.');

        const widgetNames = getWidgetNames();

        expect(widgetNames).not.toContain('FencedDivHeaderWidget');
        expect(widgetNames).not.toContain('FencedDivClosingWidget');
        expect(widgetNames).not.toContain('FencedDivReferenceWidget');
    });

    it('renders Pandoc fenced div titles and references when readable shorthand is disabled', () => {
        settings.enableReadableFencedDivSyntax = false;
        updateView('::: {.theorem #thm:label}\ncontent\n:::\n\nsee @thm:label.');

        const widgetNames = getWidgetNames();

        expect(widgetNames).toContain('FencedDivHeaderWidget');
        expect(widgetNames).toContain('FencedDivClosingWidget');
        expect(widgetNames).toContain('FencedDivReferenceWidget');
    });

    it('renders base fenced div blocks without references when fenced div extras are disabled', () => {
        settings.enableFencedDivExtras = false;
        updateView('::: {.theorem #thm:label}\ncontent\n:::\n\nsee @thm:label.');

        const widgetNames = getWidgetNames();

        expect(widgetNames).toContain('FencedDivHeaderWidget');
        expect(widgetNames).toContain('FencedDivClosingWidget');
        expect(widgetNames).not.toContain('FencedDivReferenceWidget');
    });

    it('does not render invalid comma-separated attributes that Pandoc treats as text', () => {
        updateView('::: {.theorem, #thm:label}\ncontent\n:::\n\nsee @thm:label.');

        const widgetNames = getWidgetNames();

        expect(widgetNames).not.toContain('FencedDivHeaderWidget');
        expect(widgetNames).not.toContain('FencedDivReferenceWidget');
    });

    it.each(pandocValidFencedDivDocuments)('renders documented valid fenced div form: %s', (_name, doc) => {
        updateView(doc);

        const widgetNames = getWidgetNames();
        const countWidgets = (widgetName: string): number =>
            widgetNames.filter(name => name === widgetName).length;

        expect(countWidgets('FencedDivHeaderWidget')).toBe(1);
        expect(countWidgets('FencedDivClosingWidget')).toBe(1);
        expect(countWidgets('FencedDivReferenceWidget')).toBe(doc.includes('@valid') ? 1 : 0);
    });

    it.each(pandocRejectedShortcutDocuments)('does not render Pandoc-rejected %s', (_name, doc) => {
        updateView(`${doc}\n\nReferences @id3 and @id4.`);

        const widgetNames = getWidgetNames();

        expect(widgetNames).not.toContain('FencedDivHeaderWidget');
        expect(widgetNames).not.toContain('FencedDivClosingWidget');
        expect(widgetNames).not.toContain('FencedDivReferenceWidget');
    });

    it('renders adjacent fenced divs without requiring a blank line between them', () => {
        updateView('::: {.first}\none\n:::\n::: {.second}\ntwo\n:::');

        const headerCount = getWidgetNames()
            .filter(name => name === 'FencedDivHeaderWidget')
            .length;

        expect(headerCount).toBe(2);
    });

    it('renders a nested fenced div immediately after the parent opening fence', () => {
        updateView('::: {.outer}\n::: {.inner}\ncontent\n:::\n:::');

        const headerCount = getWidgetNames()
            .filter(name => name === 'FencedDivHeaderWidget')
            .length;

        expect(headerCount).toBe(2);
    });

    it('does not render a nested fenced div after paragraph text without a blank line', () => {
        updateView('::: {.outer}\nparagraph\n::: {.inner}\ncontent\n:::\n:::');

        const headerCount = getWidgetNames()
            .filter(name => name === 'FencedDivHeaderWidget')
            .length;

        expect(headerCount).toBe(1);
    });

    it('renders a nested fenced div after paragraph text when separated by a blank line', () => {
        updateView('::: {.outer}\nparagraph\n\n::: {.inner}\ncontent\n:::\n:::');

        const headerCount = getWidgetNames()
            .filter(name => name === 'FencedDivHeaderWidget')
            .length;

        expect(headerCount).toBe(2);
    });

    it('renders a fenced div immediately after an ATX heading', () => {
        updateView('# Heading\n::: {.note}\ncontent\n:::');

        expect(getWidgetNames()).toContain('FencedDivHeaderWidget');
    });

    it('renders a fenced div immediately after a fenced code block', () => {
        updateView('```\ncode\n```\n::: {.note}\ncontent\n:::');

        expect(getWidgetNames()).toContain('FencedDivHeaderWidget');
    });

    it.each([
        ['a setext heading', 'Heading\n======='],
        ['a closing HTML tag', '<div>\ntext\n</div>'],
        ['a link definition', '[link]: https://example.com']
    ])('renders a fenced div immediately after %s', (_name, before) => {
        updateView(`${before}\n::: {.note}\ncontent\n:::`);

        expect(getWidgetNames()).toEqual(['FencedDivHeaderWidget', 'FencedDivClosingWidget']);
    });

    it('does not render a fenced div in an HTML comment', () => {
        updateView('<!--\n\n::: note\ntext\n:::\n\n-->');

        expect(getWidgetNames()).toEqual([]);
        expect(getLineClasses()).toEqual([]);
    });

    it('does not end a fenced div in its code', () => {
        updateView('::: note\n```\n:::\n```\nmore\n:::');

        const lines = listDecorations(pipeline.process(view, settings))
            .filter(({ spec }) => spec.class?.includes('cm-pem-fenced-div-line'))
            .map(({ from }) => view.state.doc.lineAt(from).number);
        expect(lines).toEqual([1, 5, 6]);
    });

    it('does not render a fenced div immediately after inline HTML span text', () => {
        updateView('<span>x</span>\n::: {.note}\ncontent\n:::');

        expect(getWidgetNames()).not.toContain('FencedDivHeaderWidget');
    });

    it('does not render indented openings that Pandoc treats as text', () => {
        updateView(' ::: {.note}\ncontent\n:::');

        expect(getWidgetNames()).not.toContain('FencedDivHeaderWidget');
    });

    it('keeps marker-only content after a fenced div opener as plain text', () => {
        updateView('::: title\n: text\n:::');

        const widgetNames = getWidgetNames();
        const lineClasses = getLineClasses();

        expect(widgetNames).toContain('FencedDivHeaderWidget');
        expect(widgetNames).toContain('FencedDivClosingWidget');
        expect(widgetNames).not.toContain('DefinitionBulletWidget');
        expect(lineClasses).toContainEqual(expect.stringContaining('cm-pem-fenced-div-content'));
        expect(lineClasses).not.toContainEqual(expect.stringContaining('cm-pem-definition-paragraph'));
    });

    it('still renders real definition lists inside fenced div content', () => {
        updateView('::: title\nTerm\n: text\n:::');

        const widgetNames = getWidgetNames();

        expect(widgetNames).toContain('FencedDivHeaderWidget');
        expect(widgetNames).toContain('FencedDivClosingWidget');
        expect(widgetNames).toContain('DefinitionBulletWidget');
    });
});
