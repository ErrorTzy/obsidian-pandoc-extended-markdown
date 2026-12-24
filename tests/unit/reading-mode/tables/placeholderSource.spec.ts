import { createPlaceholderSource } from '../../../../src/reading-mode/features/tables/placeholderSource';
import { getTableSource } from '../../../../src/reading-mode/features/tables/tableSource';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';

function createSource(lines: string[], lineStart = 0, settings = {}): string[] {
    const { blocks } = getTableSource(
        lines.join('\n'), createProcessorConfig({}, normalizeSettings(settings)));
    return createPlaceholderSource(lines, { lineStart, lineEnd: lines.length - 1 }, blocks)
        .split('\n');
}

const OPENING = '<pre class="pem-table-placeholder-0">';

describe('source with placeholders for tables', () => {
    it('keeps the numbers of all other lines', () => {
        const lines = ['- a', '', '  A    B', '  ---  ---', '  1    2', '', '- [ ] b'];

        expect(createSource(lines)).toEqual(['- a', '', `  ${OPENING}`, '  .', '  </pre>', '', '- [ ] b']);
    });

    it('starts a list item with a placeholder', () => {
        expect(createSource(['- | A | B |', '  |---|---|', '  | 1 | 2 |', '- next']))
            .toEqual([`- ${OPENING}`, '  .', '  </pre>', '- next']);
    });

    it('marks all lines in a quote, even those of a lazy table', () => {
        expect(createSource(['> x', '>', '> A    B', '> ---  ---', '> 1    2']))
            .toEqual(['> x', '>', `> ${OPENING}`, '> .', '> </pre>']);
    });

    it('fills the blank lines of a multiline table, which would make a list loose', () => {
        const table = ['-----------', 'A    B', '---- ------', '1    two', '', '2    x', '-----------'];

        expect(createSource(table)).toEqual([OPENING, ...table.slice(2).map(() => '.'), '</pre>']);
    });

    it('replaces a block of one line', () => {
        expect(createSource(['- (@a) x', '- b'])).toEqual([`- ${OPENING}</pre>`, '- b']);
    });

    it('removes the indentation of a list which nothing renders', () => {
        const lines = ['A.  item', '', '    text', '', '    A    B', '    ---  ---', '    1    2'];

        expect(createSource(lines, 2, { enableFancyLists: false })).toEqual(['text', '', OPENING, '.', '</pre>']);
    });
});
