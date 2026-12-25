import type { syntaxTree } from '@codemirror/language';

import type { DocumentRange } from '../../shared/textStyles/documentSpans';

/** Obsidian hides these characters, except in brackets. */
const FORMATTING_TOKEN =
    /^(?=.*hmd-barelink).*formatting-(?:strong|em|strikethrough|highlight|code|escape)(?![a-z])/;

/** Find the marks of emphasis and other formatting in brackets, such as those of `[*a* b]`. */
export function findBracketedFormatting(
    tree: ReturnType<typeof syntaxTree>,
    from: number,
    to: number
): DocumentRange[] {
    const found: DocumentRange[] = [];
    tree.iterate({
        from,
        to,
        enter: node => {
            if (FORMATTING_TOKEN.test(node.type.name) && node.from >= from && node.to <= to) {
                found.push({ from: node.from, to: node.to });
            }
        }
    });
    return found;
}
