import type { PandocBlockContainer, PandocBlockOptions } from '../tables/blockWalker';

import { walkPandocBlocks } from '../tables/blockWalker';
import { createDocumentLines, getRawColumn } from '../tables/documentTables';

/** A term of a definition list. */
export interface DefinedTerm {
    /** Where its text starts in the source. */
    position: { line: number; ch: number };
    term: string;
    /** The Markdown of its definitions, without their markers and indentation. */
    definitions: string[];
}

const DEFINITION_MARKER = /^ {0,3}[:~]/;

/** Find the terms of a document, except those in tables, in the order of their lines. */
export function readDefinedTerms(text: string, options: PandocBlockOptions): DefinedTerm[] {
    if (!/[:~]/.test(text)) {
        return [];
    }
    const lines = text.split('\n');
    const terms: DefinedTerm[] = [];
    const definitions = new WeakMap<PandocBlockContainer, string[]>();
    walkPandocBlocks(createDocumentLines(lines), options, {
        onListItem: (container, start, _end, item) => {
            if (DEFINITION_MARKER.test(container.texts[start])) {
                const known = definitions.get(container) ?? [];
                known.push(item.texts.join('\n').trimEnd());
                definitions.set(container, known);
            }
        },
        onBlock: (container, start, _end, kind) => {
            if (kind !== 'definition') {
                return;
            }
            const { line, offset } = container.lines[start];
            const term = container.texts[start];
            const indentation = term.length - term.trimStart().length;
            terms.push({
                position: { line, ch: getRawColumn(lines[line], offset + indentation) },
                term: term.trim(),
                definitions: definitions.get(container) ?? []
            });
            definitions.delete(container);
        }
    });
    return terms.sort((left, right) => left.position.line - right.position.line);
}
