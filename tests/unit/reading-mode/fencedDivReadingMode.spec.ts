import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { SettingSwitches } from '../../../src/shared/types/settingsTypes';
import { createSections } from './fakeMarkdown';
import { FakePreview } from './tables/fakePreview';

const TITLE = '.pem-fenced-div-title';
const REFERENCE = '.pem-fenced-div-reference';

const wait = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 30));

/** How the divs change with edits is tested in `editedFencedDivs.spec.ts`. */
describe('fenced divs in Reading mode', () => {
    const show = async (text: string, settings: Partial<SettingSwitches> = {}): Promise<HTMLElement> => {
        const preview = new FakePreview();
        preview.settings = settings;
        preview.render(text, createSections(text));
        await wait();
        return preview.container;
    };
    const getTexts = (root: Element, selector: string): (string | null)[] =>
        Array.from(root.querySelectorAll(selector), element => element.textContent);

    afterEach(() => pluginStateManager.clearAllStates());

    it('have the attributes, the title, and the references of their source', async () => {
        const root = await show(
            '::: {.theorem .main #thm:a title="Theorem &"}\nx\n:::\n\nSee @thm:a.\n\n::: Case & accent #b\ny\n:::');
        const [theorem, shorthand] = Array.from(root.querySelectorAll<HTMLElement>('.pem-fenced-div'));

        expect(theorem.dataset.pandocDivId).toBe('thm:a');
        expect(Array.from(theorem.classList)).toEqual(expect.arrayContaining(
            ['theorem', 'main', 'pem-fenced-div-theorem', 'pem-fenced-div-main']));
        expect(Array.from(shorthand.classList)).toEqual(expect.arrayContaining(
            ['Case', '&', 'accent', 'pem-fenced-div-case', 'pem-fenced-div-accent']));
        expect(getTexts(theorem, TITLE)).toEqual(['Theorem 1']);
        expect(root.querySelector<HTMLElement>(REFERENCE)?.dataset.pandocDivRef).toBe('thm:a');
        expect(getTexts(root, REFERENCE)).toEqual(['Theorem 1']);
    });

    it('can have titles beside their attributes, which count on in other sections', async () => {
        const root = await show([
            '::: {.case #a} Case &\nx\n:::', '::: Case &.& {.case}\nx\n:::',
            '::: Case & {.case}\nx\n:::', '::: {.case #b title="Case &.&"}\nx\n:::', '@a, @b'
        ].join('\n\n'));

        expect(getTexts(root, TITLE)).toEqual(['Case 1', 'Case 1.1', 'Case 2', 'Case 2.1']);
        expect(getTexts(root, REFERENCE)).toEqual(['Case 1', 'Case 2.1']);
    });

    it.each([
        ['without the shorthand', { enableReadableFencedDivSyntax: false }, ['T'], ['T'], '::: My note'],
        ['without titles and references', { enableFencedDivExtras: false }, [], [], '@a'],
        ['turned off', { enableFencedDivs: false }, [], [], '::: {#a title="T"}']
    ])('can be %s', async (_name, settings, titles, references, rest) => {
        const root = await show('::: {#a title="T"}\nx\n:::\n\n@a\n\n::: My note\ny\n:::', settings);

        expect(getTexts(root, TITLE)).toEqual(titles);
        expect(getTexts(root, REFERENCE)).toEqual(references);
        expect(root.textContent).toContain(rest);
        expect(root.querySelectorAll('.pem-fenced-div')).toHaveLength(settings.enableFencedDivs === false ? 0
            : settings.enableReadableFencedDivSyntax === false ? 1 : 2);
    });

    it('keep the elements which other plugins and Obsidian have changed', async () => {
        const math = (name: string): string => `<span class="math is-loaded">${name}</span>`;
        const preview = new FakePreview();
        preview.render('::: a\n::: b\n$m$ x\n:::\ny $n$\n$$o$$ z\n:::', [[
            `<p>::: a<br>::: b<br>${math('m')} x<br>:::<br>y ${math('n')}<br>${math('o')} z<br>:::</p>`, 0, 6]]);
        const formulas = Array.from(preview.container.querySelectorAll('.math'));
        await wait();

        const [outer, inner] = Array.from(preview.container.querySelectorAll('.pem-fenced-div'));
        expect(Array.from(preview.container.querySelectorAll('.math'))).toEqual(formulas);
        expect(formulas.map(formula => formula.closest('.pem-fenced-div'))).toEqual([inner, outer, outer]);
        expect(preview.container.textContent).not.toContain(':::');
    });

    it('have a definition list as a whole in them', async () => {
        const root = await show('::: note\n\nTerm\n\n:   One\n\n:   - item\n\n:::\n\nafter');
        const content = root.querySelector('.pem-fenced-div-content');

        expect(content?.querySelectorAll('dl')).toHaveLength(1);
        expect(content?.querySelectorAll('dl > dd')).toHaveLength(2);
        expect(content?.textContent).not.toContain('after');
    });
});
