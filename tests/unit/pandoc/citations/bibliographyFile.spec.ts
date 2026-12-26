import { describe, expect, it } from '@jest/globals';
import { load } from 'js-yaml';

import { readBibliographyFile } from '../../../../src/pandoc/core/citations/bibliographyFile';

const read = (path: string, text: string) => readBibliographyFile(path, text, load);
const keys = (path: string, text: string) => {
    const bibliography = read(path, text);
    return bibliography && [...bibliography.keys()];
};

describe('lists of sources', () => {
    it.each<[string, string, string[]]>([
        ['entries', '@book{a, title = {A}}\n@Article {b:1/x ,title="B, {"}c"}', ['a', 'b:1/x']],
        ['other keys', '@book{a, ids = {b, c}, title = {A}}', ['a', 'b', 'c']],
        ['Chinese keys', '@misc{中文key, title={x}}', ['中文key']],
        ['text and comments between entries', 'Text\n% @book{x, title={x}}\n@comment{ @book{y, title={y}} }\n' +
            '@string{ams = "AMS"}\n@preamble{"x"}\n@book{a, title = {x \\} y} # ams}', ['a']],
        ['no entries', '% nothing', []]
    ])('of BibTeX can have %s', (_name, text, expected) => {
        expect(keys('/a.bib', text)).toEqual(expected);
    });

    it.each([
        ['an entry which is not closed', '@book{a, title={x}\n@book{b, title={y}}'],
        ['an entry in parentheses', '@book(a, title={x})'],
        ['an entry without a key', '@book{title = {x}}'],
        ['another encoding', '@book{a, title={\ufffd}}']
    ])('are not judged if they have %s', (_name, text) => {
        expect(keys('/a.bib', text)).toBeUndefined();
    });

    it('can be in CSL JSON and CSL YAML', () => {
        expect(keys('/a.json', '[{"id":"a"},{"id":5}]')).toEqual(['a', '5']);
        expect(keys('/a.json', '{"items":[{"id":"a"}]}')).toEqual(['a']);
        expect(keys('/a.yaml', '---\nreferences:\n- id: a\n  title: T\n- id: b\n...\n')).toEqual(['a', 'b']);
        expect(keys('/a.yml', '- id: a\n')).toEqual(['a']);
    });

    it('are not judged in other files', () => {
        expect(keys('/a.json', '{"nodes":[]}')).toBeUndefined();
        expect(keys('/a.json', '[{"title":"no id"}]')).toBeUndefined();
        expect(keys('/a.json', '[')).toBeUndefined();
        expect(keys('/a.yaml', 'a: [')).toBeUndefined();
        expect(keys('/a.ris', 'TY  - BOOK')).toBeUndefined();
        expect(keys('/a.xml', '<xml/>')).toBeUndefined();
    });

    it('have the text which references can show', () => {
        expect(read('/a.bib', '@book{a, title = {{A} 数}, abstract = {≥, x}, year = 1999, file = {/ф.pdf}}')?.get('a'))
            .toBe('A 数\n1999');
        expect(read('/a.json', '[{"id":"a","title":"数","abstract":"≥","author":[{"family":"陈"}]}]')?.get('a'))
            .toBe('a\n数\n陈');
    });

    it('can be long', () => {
        const text = Array.from({ length: 20_000 }, (_, index) => `@book{k${index}, title = {T {x} ${index}}}`).join('\n');
        const start = performance.now();
        expect(keys('/a.bib', text)).toHaveLength(20_000);
        expect(keys('/a.bib', '%'.repeat(200_000))).toEqual([]);
        expect(keys('/a.bib', `@book{a, x = ${'{'.repeat(200_000)}`)).toBeUndefined();
        expect(performance.now() - start).toBeLessThan(2000);
    });
});
