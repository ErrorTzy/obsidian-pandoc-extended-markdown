import { CustomLabelPanelModule } from '../../../src/views/panels/modules/CustomLabelPanelModule';
import { DefinitionListPanelModule } from '../../../src/views/panels/modules/DefinitionListPanelModule';
import { ExampleListPanelModule } from '../../../src/views/panels/modules/ExampleListPanelModule';
import { FencedDivPanelModule } from '../../../src/views/panels/modules/FencedDivPanelModule';
import { FootnotePanelModule } from '../../../src/views/panels/modules/FootnotePanelModule';
import { openPanel, PanelClass } from './panelHarness';

jest.mock('obsidian');

const writeText = jest.fn().mockResolvedValue(undefined);

/** Show a note, and get the texts of all items. */
function getItemTexts(Module: PanelClass, note: string): string[][] {
    return openPanel(Module, note).getItems().map(item => [
        ...Array.from(item.querySelectorAll('.pem-panel-identity-part'), ({ textContent }) => textContent ?? ''),
        item.querySelector('.pem-panel-item-preview')?.textContent ?? ''
    ]);
}

describe('items of panels', () => {
    beforeEach(() => {
        writeText.mockClear();
        Object.assign(navigator, { clipboard: { writeText } });
    });

    afterEach(() => jest.restoreAllMocks());

    it.each<[string, PanelClass, string, string[][]]>([
        [
            'custom labels where they are, though those in footnotes are numbered at the reference',
            CustomLabelPanelModule,
            '{::P(#a)} x[^1]\n\n- {::P(#b)} y\n\n[^1]: {::P(#n)} z\n\n```\n{::Q} code\n```',
            [['P1', 'x[^1]'], ['P3', 'y'], ['P2', 'z']]
        ],
        ['examples', ExampleListPanelModule, '(@a) x\n(@) y', [['1', '@a', 'x'], ['2', '@', 'y']]],
        [
            'fenced divs, also those without a title or id',
            FencedDivPanelModule,
            '::: {.theorem #thm}\nx\n:::\n\n::: {#id}\ny\n:::\n\n::: {.lemma}\nz\n:::',
            [['Theorem', '@thm', 'x'], ['', '@id', 'y'], ['Lemma', 'z']]
        ],
        ['footnotes', FootnotePanelModule, 'a[^x]\n\n[^x]: b', [['[^x]', 'b']]]
    ])('lists %s', (_name, Module, note, texts) => {
        expect(getItemTexts(Module, note)).toEqual(texts);
    });

    it('lists several definitions of a term as bullets', () => {
        const { container } = openPanel(DefinitionListPanelModule, 'Term\n: a\n: b');
        expect(container.querySelector('.pem-definition-list-view-term')?.textContent).toBe('Term');
        expect(Array.from(container.querySelectorAll('.pem-definition-list-view-definitions li'),
            ({ textContent }) => textContent)).toEqual(['a', 'b']);
    });

    it.each<[string, PanelClass, string]>([
        ['{::P(#a)}', CustomLabelPanelModule, '{::P(#a)} x'],
        ['(@a)', ExampleListPanelModule, '(@a) x'],
        ['@thm', FencedDivPanelModule, '::: {#thm}\nx\n:::']
    ])('copies %s when the label is clicked', (syntax, Module, note) => {
        openPanel(Module, note).click('button.pem-panel-identity-part');
        expect(writeText.mock.calls).toEqual([[syntax]]);
    });

    it.each<[string, PanelClass, string, number]>([
        ['custom label', CustomLabelPanelModule, 'x\n\n{::P} y', 2],
        ['example', ExampleListPanelModule, 'x\n\n(@a) y', 2],
        ['definition list', DefinitionListPanelModule, 'x\n\nTerm\n: y', 2],
        ['fenced div, behind its fence', FencedDivPanelModule, 'x\n\n::: {.a}\n\ny\n:::', 4],
        ['footnote', FootnotePanelModule, 'x[^1]\n\n[^1]: y', 2]
    ])('goes to a %s when its content is clicked', (_name, Module, note, line) => {
        const { click, setCursor } = openPanel(Module, note);
        click('.pem-panel-item-preview');
        expect(setCursor.mock.calls).toEqual([[{ line, ch: 0 }]]);
    });

    it.each<[string, PanelClass]>([
        ['No custom labels found', CustomLabelPanelModule],
        ['No example lists found', ExampleListPanelModule],
        ['No definition lists found', DefinitionListPanelModule],
        ['No fenced divs found', FencedDivPanelModule],
        ['No footnotes found', FootnotePanelModule]
    ])('says %s', (message, Module) => {
        expect(openPanel(Module, 'text').container.textContent).toContain(message);
    });
});
