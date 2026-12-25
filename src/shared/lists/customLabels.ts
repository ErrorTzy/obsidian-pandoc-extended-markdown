/** An item of a custom label list, such as `{::P} text`, `{::P(#a)} text`, or `{::(#a)} text`. */
const CUSTOM_LABEL_ITEM = /^(\s*)(\{::([^}]+)\})(\s+)/;
const CUSTOM_LABEL_REFERENCE = /\{::([^}]+)\}/g;

/** Match the indentation, the marker, the label in it, and the space after it. */
export function matchCustomLabelItem(line: string): RegExpMatchArray | null {
    return line.match(CUSTOM_LABEL_ITEM);
}

/** Find what may refer to a custom label, along with the label. */
export function matchCustomLabelReferences(text: string): RegExpMatchArray[] {
    // No opening after the last closing brace has an end, and to search for one from each of them
    // takes long in a corrupted text with thousands.
    return [...text.slice(0, text.lastIndexOf('}') + 1).matchAll(CUSTOM_LABEL_REFERENCE)];
}
