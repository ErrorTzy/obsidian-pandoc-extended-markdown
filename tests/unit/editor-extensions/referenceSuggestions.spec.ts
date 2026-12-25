import { App, Modal } from 'obsidian';
import type { Editor, EditorPosition, EditorSuggest, EditorSuggestContext } from 'obsidian';

import type { PandocExtendedMarkdownPlugin } from '../../../src/core/main';
import { CustomLabelReferenceSuggest } from '../../../src/editor-extensions/suggestions/customLabelReferenceSuggest';
import { ExampleReferenceSuggest } from '../../../src/editor-extensions/suggestions/exampleReferenceSuggest';
import { FencedDivReferenceSuggest } from '../../../src/editor-extensions/suggestions/fencedDivReferenceSuggest';
import {
    DEFAULT_SETTINGS,
    type PandocExtendedMarkdownSettings
} from '../../../src/shared/types/settingsTypes';

type Suggester = EditorSuggest<{ label: string }>;
type SuggesterClass = new (plugin: PandocExtendedMarkdownPlugin) => Suggester;

/** An editor whose cursor is at the `|` in the last line. */
class TextEditor {
    lines: string[];
    cursor: EditorPosition;

    constructor(text: string) {
        this.lines = text.split('\n');
        const line = this.lines.length - 1;
        this.cursor = { line, ch: this.lines[line].indexOf('|') };
        this.lines[line] = this.lines[line].replace('|', '');
    }

    getValue = (): string => this.lines.join('\n');
    getLine = (line: number): string => this.lines[line];
    setCursor = (cursor: EditorPosition): void => { this.cursor = cursor; };
    replaceRange = (text: string, from: EditorPosition, to: EditorPosition): void => {
        const line = this.lines[from.line];
        this.lines[from.line] = line.slice(0, from.ch) + text + line.slice(to.ch);
    };

    /** The last line, with the cursor. */
    get result(): string {
        const line = this.lines[this.cursor.line];
        return `${line.slice(0, this.cursor.ch)}|${line.slice(this.cursor.ch)}`;
    }
}

function open(
    Suggest: SuggesterClass,
    text: string,
    settings: Partial<PandocExtendedMarkdownSettings> = {}
) {
    const plugin = { app: new App(), settings: { ...DEFAULT_SETTINGS, enableCustomLabelLists: true, ...settings } };
    const suggester = new Suggest(plugin as unknown as PandocExtendedMarkdownPlugin);
    const textEditor = new TextEditor(text);
    const editor = textEditor as unknown as Editor;
    const trigger = suggester.onTrigger(textEditor.cursor, editor, null);
    const context = trigger && { ...trigger, editor } as EditorSuggestContext;
    suggester.context = context;
    const suggestions = context ? suggester.getSuggestions(context) as { label: string }[] : [];
    return {
        query: trigger?.query,
        labels: suggestions.map(({ label }) => label),
        rendered: suggestions.map(suggestion => {
            const parent = new Modal(new App()).contentEl;
            suggester.renderSuggestion(suggestion, parent);
            return parent;
        }),
        select(index: number): string {
            suggester.selectSuggestion(suggestions[index], new MouseEvent('click'));
            return textEditor.result;
        }
    };
}

const getTexts = (elements: HTMLElement[], selector: string): (string | null)[] =>
    elements.map(element => element.querySelector(selector)?.textContent ?? null);

describe('Suggestions for examples', () => {
    const text = '(@Beta) Second\n(@alpha) First\n(@) Without label\n(@Beta) Again\n\n';

    it('offers the first item of each label', () => {
        const { labels, rendered } = open(ExampleReferenceSuggest, `${text}See (@|`);

        expect(labels).toEqual(['alpha', 'Beta']);
        expect(getTexts(rendered, '.pem-suggestion-title')).toEqual(['@alpha', '@Beta']);
        expect(getTexts(rendered, '.pem-suggestion-preview')).toEqual(['First', 'Second']);
    });

    it('filters by what is typed and closes the reference', () => {
        const suggestions = open(ExampleReferenceSuggest, `${text}See (@x) and (@be| there`);

        expect(suggestions.query).toBe('be');
        expect(suggestions.labels).toEqual(['Beta']);
        expect(suggestions.select(0)).toBe('See (@x) and (@Beta)| there');
        expect(open(ExampleReferenceSuggest, `${text}See (@be|)`).select(0)).toBe('See (@Beta)|');
    });

    it('does not open elsewhere', () => {
        expect(open(ExampleReferenceSuggest, `${text}See (@Beta) |`).query).toBeUndefined();
        expect(open(ExampleReferenceSuggest, `${text}See @|`).query).toBeUndefined();
        expect(open(ExampleReferenceSuggest, `${text}(@|`, { enableExampleLists: false }).query)
            .toBeUndefined();
    });
});

describe('Suggestions for custom labels', () => {
    const text = '{::P(#a)P} First\n{::Q(#x)} Second\n{::P1X} Third\n{::P1X} Again\n\n';

    it('shows the numbers of placeholders next to their names', () => {
        const { labels, rendered } = open(CustomLabelReferenceSuggest, `${text}See {::|`);

        expect(labels).toEqual(['P(#a)P', 'P1X', 'Q(#x)']);
        expect(getTexts(rendered, '.pem-suggestion-title')).toEqual(['::P1(#a)P', '::P1X', '::Q2(#x)']);
        expect(getTexts(rendered, '.pem-suggestion-number')).toEqual(['1', null, '2']);
        expect(getTexts(rendered, '.pem-suggestion-placeholder')).toEqual(['(#a)', null, '(#x)']);
        expect(getTexts(rendered, '.pem-suggestion-preview')).toEqual(['First', 'Third', 'Second']);
    });

    it('finds labels by their source and by their numbers', () => {
        expect(open(CustomLabelReferenceSuggest, `${text}{::p1|`).labels).toEqual(['P(#a)P', 'P1X']);
        expect(open(CustomLabelReferenceSuggest, `${text}{::P(#|`).labels).toEqual(['P(#a)P']);
    });

    it('inserts the source of the label', () => {
        expect(open(CustomLabelReferenceSuggest, `${text}See {::P1| there`).select(0))
            .toBe('See {::P(#a)P}| there');
        expect(open(CustomLabelReferenceSuggest, `${text}{::Q|}`).select(0)).toBe('{::Q(#x)}|');
    });

    it('does not open elsewhere', () => {
        expect(open(CustomLabelReferenceSuggest, `${text}{::P1X} |`).query).toBeUndefined();
        expect(open(CustomLabelReferenceSuggest, `${text}{:|`).query).toBeUndefined();
        expect(open(CustomLabelReferenceSuggest, `${text}{::|`, { enableCustomLabelLists: false }).query)
            .toBeUndefined();
    });
});

describe('Suggestions for fenced divs', () => {
    const text = [
        '::: {.theorem #thm:pythagoras title="Theorem &"}',
        'For a right triangle,',
        'a^2 + b^2 = c^2.',
        ':::',
        '',
        '::: Warning #warn title="Warning &"',
        ':::',
        '',
        '```',
        '::: {.theorem #code}',
        ':::',
        '```',
        ''
    ].join('\n');

    it('shows the text of the reference and the start of the content', () => {
        const { labels, rendered } = open(FencedDivReferenceSuggest, `${text}See @|`);

        expect(labels).toEqual(['thm:pythagoras', 'warn']);
        expect(getTexts(rendered, '.pem-suggestion-title')).toEqual(['@thm:pythagoras', '@warn']);
        expect(getTexts(rendered, '.pem-suggestion-preview')).toEqual([
            'Theorem 1 - For a right triangle, a^2 + b^...',
            'Warning 1 - (no content)'
        ]);
        expect(open(FencedDivReferenceSuggest, `${text}@|`, { enableReadableFencedDivSyntax: false }).labels)
            .toEqual(['thm:pythagoras']);
    });

    it('finds divs by id and by the text of the reference', () => {
        expect(open(FencedDivReferenceSuggest, `${text}@thm|`).select(0)).toBe('@thm:pythagoras|');
        expect(open(FencedDivReferenceSuggest, `${text}@Theo|`).labels).toEqual(['thm:pythagoras']);
    });

    it.each(['See [see @|', 'See -@|', 'Here; @|', '[one]; @|', '，@|', '`code` @|', '*a* b/@|'])(
        'opens in %s', line => {
            expect(open(FencedDivReferenceSuggest, text + line).labels).toEqual(['thm:pythagoras', 'warn']);
        });

    it.each(['See (@|', 'See @thm |'])('does not open in %s', line => {
        expect(open(FencedDivReferenceSuggest, text + line).query).toBeUndefined();
    });

    it.each(['See [@|', 'See [-@|', 'See [@one; @|', 'See [@one; -@th|'])(
        'leaves the start of a citation in brackets to other plugins in %s', line => {
            expect(open(FencedDivReferenceSuggest, text + line).query).toBeUndefined();
        });

    it.each(['mail a@exam|', '见@th|', 'é@th|', '1@th|', 'a.@th|', '*a*@th|', '\\@th|', '`@th|`'])(
        'does not open in %s, which Pandoc reads as text', line => {
            expect(open(FencedDivReferenceSuggest, text + line).query).toBeUndefined();
        });

    it('does not open if fenced divs or their extras are off', () => {
        expect(open(FencedDivReferenceSuggest, `${text}@|`, { enableFencedDivs: false }).query)
            .toBeUndefined();
        expect(open(FencedDivReferenceSuggest, `${text}@|`, { enableFencedDivExtras: false }).query)
            .toBeUndefined();
    });
});
