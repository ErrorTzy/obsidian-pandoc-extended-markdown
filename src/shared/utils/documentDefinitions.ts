import type { PandocBlockContainer, PandocBlockKind, PandocBlockOptions } from '../tables/blockWalker';

import { walkPandocBlocks } from '../tables/blockWalker';
import { createDocumentLines, getRawColumn } from '../tables/documentTables';
import { endsParagraph, isBlankLine, skipBlankLines } from '../tables/sourceLines';

/** A term of a definition list. */
export interface DefinedTerm {
    /** Where its text starts in the source. */
    position: { line: number; ch: number };
    term: string;
    /** The Markdown of its definitions, without their markers and indentation. */
    definitions: string[];
}

export interface Definition {
    /** The lines without the marker and the indentation. */
    content: PandocBlockContainer;
    /** Tells for each paragraph directly in the definition whether it is just text. */
    plainParagraphs: boolean[];
}

/** A term with its definitions, and their lines in the container of the list. */
export interface DefinitionItem {
    term: string;
    start: number;
    end: number;
    definitions: Definition[];
}

export interface DefinitionList {
    container: PandocBlockContainer;
    items: DefinitionItem[];
}

const DEFINITION_MARKER = /^ {0,3}[:~]/;

/** Collects definition lists from the blocks which `walkPandocBlocks()` finds. */
export class DefinitionListFinder {
    readonly lists: DefinitionList[] = [];
    private readonly lastLists = new Map<PandocBlockContainer, DefinitionList>();
    /** The definitions of each container whose term is still to come. */
    private readonly openDefinitions = new Map<PandocBlockContainer, Definition[]>();
    private readonly definitions = new Map<PandocBlockContainer, Definition>();

    /** Take a list item into account, which can be a definition. */
    addItem(container: PandocBlockContainer, start: number, content: PandocBlockContainer): void {
        if (!DEFINITION_MARKER.test(container.texts[start])) {
            return;
        }
        const definition = { content, plainParagraphs: [] };
        this.definitions.set(content, definition);
        this.openDefinitions.set(container, [...this.openDefinitions.get(container) ?? [], definition]);
    }

    /** Take a block into account, which can be one in a definition. */
    addBlock(container: PandocBlockContainer, start: number, end: number, kind: PandocBlockKind): void {
        if (kind === 'paragraph' && container.openDivCount === 0) {
            this.definitions.get(container)?.plainParagraphs.push(!endsParagraph(container, end + 1));
        }
        if (kind !== 'definition') {
            return;
        }
        const { texts } = container;
        const definitions = this.openDefinitions.get(container) ?? [];
        this.openDefinitions.delete(container);
        // Without a blank line after its term, a definition only has text.
        if (!isBlankLine(texts[start + 1])) {
            definitions.forEach(({ plainParagraphs }) => plainParagraphs.fill(true));
        }
        const item = { term: texts[start].trim(), start, end, definitions };
        const last = this.lastLists.get(container);
        if (last && skipBlankLines(texts, last.items[last.items.length - 1].end + 1) === start) {
            last.items.push(item);
            return;
        }
        const list = { container, items: [item] };
        this.lastLists.set(container, list);
        this.lists.push(list);
    }
}

/** Find the terms of a document, except those in tables, in the order of their lines. */
export function readDefinedTerms(text: string, options: PandocBlockOptions): DefinedTerm[] {
    if (!/[:~]/.test(text)) {
        return [];
    }
    const lines = text.split('\n');
    const finder = new DefinitionListFinder();
    walkPandocBlocks(createDocumentLines(lines), options, {
        onListItem: (container, start, _end, content) => finder.addItem(container, start, content),
        onBlock: (container, start, end, kind) => finder.addBlock(container, start, end, kind)
    });
    return finder.lists
        .flatMap(({ container, items }) => items.map(({ term, start, definitions }) => {
            const { line, offset } = container.lines[start];
            const indentation = container.texts[start].search(/\S/);
            return {
                position: { line, ch: getRawColumn(lines[line], offset + indentation) },
                term,
                definitions: definitions.map(({ content }) => content.texts.join('\n').trimEnd())
            };
        }))
        .sort((left, right) => left.position.line - right.position.line);
}
