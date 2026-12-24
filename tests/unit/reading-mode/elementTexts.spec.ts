import { ElementTexts } from '../../../src/reading-mode/features/definition-lists/elementTexts';
import { normalizeExistingDefinitionLists } from '../../../src/reading-mode/features/definition-lists/normalizer';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { parseHtml } from './tables/fakePreview';

const createRoot = (html: string): HTMLElement => {
    const root = document.createElement('div');
    root.append(...parseHtml(html));
    return root;
};
const getTexts = (elements: HTMLElement[]): string[] => elements.map(({ textContent }) => textContent ?? '');

describe('ElementTexts', () => {
    it('finds elements by their first line in the order of the document', () => {
        const root = createRoot('<p>B<br>: b</p><p>A<br>: a</p><ul><li>B</li></ul><p>x</p>');
        const texts = new ElementTexts(root);

        expect(getTexts(texts.findByFirstLine(['A', 'B', 'missing']))).toEqual(['B: b', 'A: a', 'B']);
        root.firstElementChild?.remove();
        expect(getTexts(texts.findByFirstLine(['B']))).toEqual(['B']);
    });

    it('finds elements by the text after a definition marker', () => {
        const texts = new ElementTexts(createRoot('<p>: one<br>more</p><p>one more</p><p>~ two</p>'));

        expect(getTexts(texts.findByMarkedText(['one more', 'two']))).toEqual([': onemore', '~ two']);
    });

    it('finds items of native lists by their term, whether it is in a list or not', () => {
        const texts = new ElementTexts(createRoot('<ul><li>A<br>: a</li>' +
            '<li><dl class="pem-definition-list"><dt>A</dt><dd>a</dd></dl></li><li>B</li></ul><p>A</p>'));

        expect(texts.findListItems(['A']).map(({ tagName }) => tagName)).toEqual(['LI', 'LI']);
        expect(texts.getLists()).toHaveLength(1);
    });

    it.each([
        ['list items', (index: number) => `- Term ${index}\n  :   Text ${index}`, 'ul', 'li'],
        ['quotes', (index: number) => `> Term ${index}\n:   Text ${index}\n`, 'blockquote', 'p']
    ])('replaces definitions in thousands of %s', (_name, createSource, parent, child) => {
        const count = 1500;
        const indices = Array.from({ length: count }, (_, index) => index);
        const items = indices.map(index => `<${child}>Term ${index}<br>:   Text ${index}</${child}>`);
        const root = createRoot(parent === 'ul'
            ? `<ul>${items.join('')}</ul>`
            : items.map(item => `<${parent}>${item}</${parent}>`).join(''));
        const text = indices.map(createSource).join('\n');
        const config = createProcessorConfig({}, {
            ...normalizeSettings({}), enableListsWithoutPrecedingBlankline: false
        });
        const start = performance.now();

        normalizeExistingDefinitionLists(root, { sourcePath: 'note.md' } as never, config, undefined, text);

        expect(root.querySelectorAll('dl.pem-definition-list')).toHaveLength(count);
        expect(performance.now() - start).toBeLessThan(5000);
    });
});
