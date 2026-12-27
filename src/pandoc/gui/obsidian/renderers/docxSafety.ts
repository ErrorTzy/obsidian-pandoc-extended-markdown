/** An element of a document which docx-preview has parsed. Its types are not exported. */
interface ParsedElement {
    type?: unknown;
    char?: unknown;
    children?: unknown;
}

/** A file of a DOCX file as docx-preview has parsed it: the text, a header, a footer, or the notes. */
interface ParsedPart {
    body?: unknown;
    rootElement?: unknown;
    notes?: unknown;
    comments?: unknown;
}

/** The code of a character in a `w:sym` element. */
const SYMBOL_CODE = /^[0-9a-f]{1,6}$/i;
/** U+FFFD, the character for what is not known. */
const UNKNOWN_SYMBOL = 'FFFD';
/** The only targets which a link of a preview keeps. */
const SAFE_LINK_TARGET = /^(?:https?|mailto):/i;

/**
 * docx-preview writes the code of a symbol into `innerHTML` of an element which it creates in the
 * document of the app, so a file could put any markup there. A code which is no number becomes the
 * character for what is not known.
 *
 * `parsed` is what `parseAsync` of docx-preview returns.
 */
export function removeMarkupFromSymbols(parsed: unknown): void {
    const parts = (parsed as { parts?: unknown } | null)?.parts;
    const pending: unknown[] = asArray(parts).flatMap((part: ParsedPart | null) =>
        [part?.body, part?.rootElement, ...asArray(part?.notes), ...asArray(part?.comments)]);

    for (let element = pending.pop(); pending.length > 0 || element; element = pending.pop()) {
        if (typeof element !== 'object' || element === null) continue;
        const { type, char, children } = element as ParsedElement;
        if (type === 'symbol' && !(typeof char === 'string' && SYMBOL_CODE.test(char))) {
            (element as ParsedElement).char = UNKNOWN_SYMBOL;
        }
        pending.push(...asArray(children));
    }
}

/**
 * Takes the targets of the links in `container` which do not lead to the web or to a mail address,
 * like those which would run a script or open a file. The text of the link stays.
 */
export function removeUnsafeLinks(container: ParentNode): void {
    for (const link of Array.from(container.querySelectorAll('a[href]'))) {
        if (!SAFE_LINK_TARGET.test(link.getAttribute('href') ?? '')) link.removeAttribute('href');
    }
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}
