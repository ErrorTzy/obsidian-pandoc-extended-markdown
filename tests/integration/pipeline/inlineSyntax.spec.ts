import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { CustomLabelReferenceProcessor } from '../../../src/live-preview/pipeline/inline/CustomLabelReferenceProcessor';
import { ExampleReferenceProcessor } from '../../../src/live-preview/pipeline/inline/ExampleReferenceProcessor';
import { FencedDivReferenceProcessor } from '../../../src/live-preview/pipeline/inline/FencedDivReferenceProcessor';
import { SmartDashProcessor } from '../../../src/live-preview/pipeline/inline/SmartDashProcessor';
import { SubscriptProcessor } from '../../../src/live-preview/pipeline/inline/SubscriptProcessor';
import { SuperscriptProcessor } from '../../../src/live-preview/pipeline/inline/SuperscriptProcessor';
import { DefinitionProcessor } from '../../../src/live-preview/pipeline/structural/DefinitionProcessor';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { DefinitionBulletWidget } from '../../../src/live-preview/widgets';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';

const DEFINITIONS = '\n\n::: {.theorem #thm title="T"}\nx\n:::\n\n(@a) x\n\n(@b-c) y\n\n{::P(#p)} z\n';

interface Shown {
    from: number;
    to: number;
    decoration: { spec: { widget?: { toDOM(): HTMLElement }; inclusive?: boolean } };
}

/** Show the first paragraph of a note in Live Preview, with rendered syntax in guillemets. */
function show(text: string): string {
    const pipeline = new ProcessingPipeline(new PluginStateManager());
    [
        new CustomLabelReferenceProcessor(), new ExampleReferenceProcessor(), new FencedDivReferenceProcessor(),
        new SmartDashProcessor(), new SubscriptProcessor(), new SuperscriptProcessor()
    ].forEach(processor => pipeline.registerInlineProcessor(processor));
    pipeline.registerStructuralProcessor(new DefinitionProcessor());
    const doc = text + DEFINITIONS;
    const view = new EditorView({
        state: EditorState.create({ doc, selection: { anchor: doc.length } }),
        parent: document.createElement('div')
    });
    const { decorations } = pipeline.process(view, DEFAULT_SETTINGS) as unknown as { decorations: Shown[] };
    let shown = '';
    let end = 0;
    decorations.filter(({ to, decoration }) => decoration.spec.inclusive === false && to <= text.length &&
        !(decoration.spec.widget instanceof DefinitionBulletWidget))
        .forEach(({ from, to, decoration }) => {
            shown += `${text.slice(end, from)}«${decoration.spec.widget?.toDOM().textContent ?? ''}»`;
            end = to;
        });
    return shown + text.slice(end);
}

describe('inline syntax in Live Preview', () => {
    it.each([
        ['see @thm, [@thm], and @{thm}.', 'see «T», «T», and «T».'],
        ['a@thm [see @x] @thm [@x] \\@thm @thm.x', 'a@thm [see @x] @thm [@x] \\@thm @thm.x'],
        ['[see @thm, *p*. 3] [@thm;@thm]', '«»see «T», *p*. 3«» «T»«; »«T»'],
        ['@thm [p. 3; @thm] [@thm, (@a)] **x**@thm', '«T»«, »p. 3; «T» «T», «(1)»«» **x**@thm'],
        ['[see @thm](u) # @thm: -@thm', '[see «T»](u) # «T»: «T»']
    ])('reads the citations in %s like Pandoc', (text, expected) => {
        expect(show(text)).toBe(expected);
    });

    it.each([
        ['see @a, (@a), (see @b-c), 中@a, a@a.com', 'see «1», «(1)», (see «2»), 中«1», a«1».com'],
        ['[(@a)] [see @a] [a; (@a)] @a.b \\@a (@zz)', '[(@a)] [see @a] [a; «(1)»] @a.b \\@a (@zz)']
    ])('reads the references to examples in %s like Pandoc', (text, expected) => {
        expect(show(text)).toBe(expected);
    });

    it('renders the terms of definition lists like their definitions', () => {
        expect(show('H~2~ (@a) @thm {::P(#p)} -- x\n:   H~2~ (@a) @thm {::P(#p)} -- x'))
            .toBe('H«2» «(1)» «T» «(P1)» «\u2013» x\n:   H«2» «(1)» «T» «(P1)» «\u2013» x');
    });

    it('keeps the text of wikilinks, which is no Markdown', () => {
        expect(show('[[A -- B]] ![[2^3^]] [[A|(@a) -- H~2~]] [a -- b](u) x -- y'))
            .toBe('[[A -- B]] ![[2^3^]] [[A|(@a) -- H~2~]] [a «\u2013» b](u) x «\u2013» y');
    });
});
