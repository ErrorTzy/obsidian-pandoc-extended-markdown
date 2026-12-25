import { CustomLabelPanelModule } from '../../../src/views/panels/modules/CustomLabelPanelModule';
import { DefinitionListPanelModule } from '../../../src/views/panels/modules/DefinitionListPanelModule';
import { ExampleListPanelModule } from '../../../src/views/panels/modules/ExampleListPanelModule';
import { FencedDivPanelModule } from '../../../src/views/panels/modules/FencedDivPanelModule';
import { FootnotePanelModule } from '../../../src/views/panels/modules/FootnotePanelModule';
import { openPanel, PanelClass } from './panelHarness';

jest.mock('obsidian');

const REFERENCES = "{::P(#b)} {::P(#a)'} {::(#a)+(#b)} (@one) @thm {::Q} `{::P(#a)}`";
const SHOWN = "(P2) (P1') (1+2) (1) Theorem {::Q} `{::P(#a)}`";
const NOTE = `{::P(#a)} First
{::P(#b)} Second

(@one) Example

::: {#thm .theorem}
Text
:::
`;

describe('references in panels', () => {
    beforeEach(() => {
        Object.defineProperty(global, 'ResizeObserver', { configurable: true, value: undefined });
    });

    afterEach(() => jest.restoreAllMocks());

    it.each<[string, PanelClass, string]>([
        ['custom labels', CustomLabelPanelModule, `{::R} See ${REFERENCES}`],
        ['examples', ExampleListPanelModule, `(@two) See ${REFERENCES}`],
        ['definitions', DefinitionListPanelModule, `Term\n\n:   See ${REFERENCES}`],
        ['fenced divs', FencedDivPanelModule, `::: {.remark}\nSee ${REFERENCES}\n:::`],
        ['footnotes', FootnotePanelModule, `Text[^1]\n\n[^1]: See ${REFERENCES}`]
    ])('shows what they refer to in %s', (_name, Module, item) => {
        expect(openPanel(Module, `${NOTE}\n${item}\n`).takeRendered()).toContain(`See ${SHOWN}`);
    });

    it('shows the items of a custom label list in a fenced div with their labels', () => {
        const note = '{::P(#a)} x\n\n::: {.proof}\n{::P(#b)} First\n:::';
        const [content] = openPanel(FencedDivPanelModule, note).takeRendered();
        expect(content).toBe('<span></span> (P2) First');
    });
});
