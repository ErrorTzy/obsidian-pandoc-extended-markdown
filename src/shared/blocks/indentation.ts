/** Pandoc's default distance of tab stops. */
const TAB_SIZE = 4;

/** Get the width of leading whitespace, in which a tab goes on to the next tab stop. */
export function getIndentColumns(indent: string): number {
    let columns = 0;
    for (const character of indent) {
        columns += character === '\t' ? TAB_SIZE - columns % TAB_SIZE : 1;
    }
    return columns;
}
