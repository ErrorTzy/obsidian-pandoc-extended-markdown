import type { ReadingModeContext } from '../../pipeline/types';
import type { PreviewSections } from '../../utils/previewSections';
import type { PandocDefinitionListBlock } from '../../../shared/utils/definitionListParser';

import { replaceNoteReferences } from '../../../shared/tables/noteReferences';
import { getSectionContent } from '../../utils/sectionContent';
import { RenderedNotes, getNoteReferences } from '../tables/renderedNotes';
import { getTableSource } from '../tables/tableSource';

/**
 * Carries footnote references over to a definition list. Its parts are rendered on their own,
 * where Obsidian does not know the footnotes, and only shows their labels.
 */
export class DefinitionNotes {
    constructor(
        private readonly labels: ReadonlySet<string>,
        private readonly rendered: RenderedNotes
    ) {}

    /** Find the references which Obsidian has rendered in place of a list. */
    static find(
        block: PandocDefinitionListBlock,
        context: ReadingModeContext,
        root: HTMLElement,
        preview: PreviewSections | null
    ): DefinitionNotes | null {
        if (!mayHaveNotes(block)) {
            return null;
        }
        const sections = preview?.find(block.startLine, block.endLine).sections ?? [];
        return new DefinitionNotes(
            getTableSource(context.fullSource ?? '', context.config).document.noteLabels,
            new RenderedNotes(sections.flatMap(getSectionContent), label =>
                getNoteReferences(root).find(note => note.label === label)?.element ?? null)
        );
    }

    /** Replace the references in the source of a part, which is called in reading order. */
    prepare(source: string): string {
        return replaceNoteReferences(source, this.labels, label =>
            this.rendered.render(label, label ?? '*'));
    }

    restore(root: HTMLElement): void {
        this.rendered.restore(root);
    }
}

function mayHaveNotes({ items }: PandocDefinitionListBlock): boolean {
    return items.some(({ term, definitions }) =>
        [term, ...definitions.flatMap(({ lines }) => lines)].some(line =>
            line.includes('[^') || line.includes('^[')));
}
