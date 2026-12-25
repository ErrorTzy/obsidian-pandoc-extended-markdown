import { Text } from '@codemirror/state';

import { TableRenderContextFactory } from '../../../../src/live-preview/tables/tableRenderContext';
import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';
import { LookupCounter, createNoteTables } from '../../shared/tables/lookupCounter';

describe('TableRenderContextFactory', () => {
    const options = createTableOptions(DEFAULT_SETTINGS);

    function countPrecedingNotes(text: string, noteLabels: Set<string>): number[] {
        const lines = text.split('\n');
        const document = { ...parseTableDocument(lines, options), noteLabels };
        const factory = new TableRenderContextFactory(
            {} as Text, lines, document, options, DEFAULT_SETTINGS, undefined, 'note.md');
        return document.tables.map(located => {
            const { startLine, endLine } = located.table;
            return factory.create(located, lines.slice(startLine, endLine + 1).join('\n'))
                .precedingNotes;
        });
    }

    it('counts the footnote references before each table', () => {
        expect(countPrecedingNotes(createNoteTables(4), new Set(['a']))).toEqual([1, 3, 5, 7]);
    });

    it('reads the document once, however many tables have footnotes', () => {
        const labels = new LookupCounter(['a']);

        countPrecedingNotes(createNoteTables(50), labels);

        expect(labels.lookups).toBeLessThanOrEqual(100);
    });
});
