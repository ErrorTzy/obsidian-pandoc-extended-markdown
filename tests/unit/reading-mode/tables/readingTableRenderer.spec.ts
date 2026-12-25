import { App, Component } from 'obsidian';

import type { ReadingModeContext } from '../../../../src/reading-mode/pipeline/context';

import { ReadingTableRenderer } from '../../../../src/reading-mode/features/tables/readingTableRenderer';
import { RenderedNotes } from '../../../../src/reading-mode/features/tables/renderedNotes';
import { createFragmentSource, getTableSource } from '../../../../src/reading-mode/features/tables/tableSource';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';
import { LookupCounter, createNoteTables } from '../../shared/tables/lookupCounter';
import { createApp } from './fakePreview';

describe('ReadingTableRenderer', () => {
    const config = createProcessorConfig(normalizeSettings({}));

    /** Render each table on its own, as the sections of a preview do. */
    function renderNoteNumbers(count: number, noteLabels: Set<string>): number[] {
        const numbers: number[] = [];
        const notes = new RenderedNotes([]);
        const { render } = notes;
        Object.assign(notes, {
            render: (label: string | null, number: number) => {
                numbers.push(number);
                return render(label, number);
            }
        });
        const text = createNoteTables(count);
        const parent = getTableSource('', config);
        const source = createFragmentSource(
            { text, firstLine: 0 }, { ...parent, document: { ...parent.document, noteLabels } }, config);
        const context = {
            app: createApp(), config, sourcePath: 'note.md', divLabels: new Map()
        } as unknown as ReadingModeContext;
        source.blocks.forEach(block =>
            new ReadingTableRenderer(
                context, source, new Component(), notes, () => Promise.resolve(null)
            ).renderBlock(block));
        return numbers;
    }

    it('continues the numbers of the footnotes before a table', () => {
        expect(renderNoteNumbers(3, new Set(['a']))).toEqual([2, 4, 6]);
    });

    it('reads the document once, however many tables have footnotes', () => {
        const labels = new LookupCounter(['a']);

        renderNoteNumbers(50, labels);

        // Each table also looks up the reference in its own cell to replace it.
        expect(labels.lookups).toBeLessThanOrEqual(150);
    });
});
