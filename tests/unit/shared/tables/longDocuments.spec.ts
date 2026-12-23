import {
    getUsedLinkDefinitions,
    parseTableDocument
} from '../../../../src/shared/tables/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { getRawTexEnvironmentEndIndex } from '../../../../src/shared/utils/pandocBlockBoundaries';
import { createTableOptions } from '../../../../src/shared/utils/tableOptions';

/** An array which counts how many of its elements were read. */
function countReads(values: string[]): { values: string[]; getReads: () => number } {
    let reads = 0;
    return {
        values: new Proxy(values, {
            get(target, key, receiver) {
                reads += typeof key === 'string' && /^\d+$/.test(key) ? 1 : 0;
                return Reflect.get(target, key, receiver) as unknown;
            }
        }),
        getReads: () => reads
    };
}

const createEnvironment = (index: number): string[] =>
    ['\\begin{align}', `x &= ${index}`, '\\end{align}', ''];

describe('raw LaTeX environments in long documents', () => {
    it('only reads the lines of an environment to find its end', () => {
        const { values, getReads } = countReads(
            Array.from({ length: 100 }, (_, index) => createEnvironment(index)).flat());

        const ends = Array.from({ length: 100 }, (_, index) =>
            getRawTexEnvironmentEndIndex(values, 4 * index, '\\begin{align}'));

        expect(ends).toEqual(ends.map((_, index) => 4 * index + 2));
        expect(getReads()).toBeLessThanOrEqual(300);
    });

    it('has no end without a closing line', () => {
        expect(getRawTexEnvironmentEndIndex(['\\begin{a}', '\\end{b}'], 0, '\\begin{a}')).toBeNull();
        expect(getRawTexEnvironmentEndIndex(['text', '\\end{a}'], 0, 'text')).toBeNull();
    });

    it('skips tables in environments, but not after them', () => {
        const table = ['A    B', '---  ---', '1    2', ''];
        const lines = [...createEnvironment(1), '\\begin{verbatim}', '', ...table,
            '\\end{verbatim}', '', ...table];
        const { tables } = parseTableDocument(
            lines, createTableOptions(DEFAULT_SETTINGS));

        expect(tables.map(({ table: { startLine } }) => startLine)).toEqual([12]);
    });
});

describe('link definitions in long documents', () => {
    it('reads each definition once, however many tables refer to them', () => {
        const { values, getReads } = countReads(
            Array.from({ length: 100 }, (_, index) => `[r${index}]: https://example.com/${index}`));

        const used = Array.from({ length: 100 }, (_, index) =>
            getUsedLinkDefinitions(values, `1    [r${index}]`));

        expect(used).toEqual(Array.from({ length: 100 }, (_, index) =>
            [`[r${index}]: https://example.com/${index}`]));
        // Once to find the labels, and once to return the definition of each table.
        expect(getReads()).toBeLessThanOrEqual(200);
    });

    it('returns used definitions in the order of the document', () => {
        const definitions = [
            '[B b]: https://b', '[a]: https://a', 'no definition', '[A]: https://second',
            '[x[y]: https://nested', '  [c]:\n  https://c', '[unused]: https://unused'
        ];
        expect(getUsedLinkDefinitions(definitions, 'text [c][] ![A] [link][b B] [t][B B] [[x[y]'))
            .toEqual([definitions[0], definitions[1], definitions[3], definitions[4], definitions[5]]);
        expect(getUsedLinkDefinitions(definitions, 'a c (x)')).toEqual([]);
    });
});
