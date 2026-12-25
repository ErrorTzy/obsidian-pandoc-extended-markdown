import { styleContentOfSource } from '../../../src/reading-mode/features/text-styles/textStyleStep';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';

const EMBED = '<span class="internal-embed">a</span>';

describe('styled text of a source', () => {
    it.each([
        ['a wikilink', '[x [[a[b]c]] y]{.ul}', 'x <a class="internal-link">a[b]c</a> y'],
        ['an embed', '[x ![[a]] y]{.ul}', `x ${EMBED} y`]
    ])('is found around %s', (_name, source, content) => {
        const element = document.createElement('p');
        element.innerHTML = `[${content}]{.ul}`;
        styleContentOfSource(element, source, createProcessorConfig({}));

        expect(element.innerHTML).toBe(`<u class="pem-underline">${content}</u>`);
    });

    it('is not looked for in an embed, which has a source of its own', () => {
        const element = document.createElement('p');
        element.innerHTML = '<span class="internal-embed">[a]{.ul}</span> [a]{.ul}';
        styleContentOfSource(element, '![[b]] [a]{.ul}', createProcessorConfig({}));

        expect(element.innerHTML)
            .toBe('<span class="internal-embed">[a]{.ul}</span> <u class="pem-underline">a</u>');
    });
});
