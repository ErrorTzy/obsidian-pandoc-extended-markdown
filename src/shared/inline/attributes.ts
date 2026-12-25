export interface ElementAttributes {
    id: string;
    classes: string[];
    keyValues: Array<[string, string]>;
}

interface ParsedAttributes {
    attributes: ElementAttributes;
    end: number;
}

const ATTRIBUTE_IDENTIFIER = /^#([\p{L}\p{N}_:.-]+)/u;
const ATTRIBUTE_CLASS = /^\.(\p{L}[\p{L}\p{N}_:.-]*)/u;
const ATTRIBUTE_KEY = /^(\p{L}[\p{L}\p{N}_:.-]*)=/u;
/** Spaces with at most one newline, which may not start a blank line. */
const ATTRIBUTE_SPACING = /^[ \t]*(?:\n(?![ \t]*(?:\n|$))[ \t]*)?/;

export function createEmptyAttributes(): ElementAttributes {
    return { id: '', classes: [], keyValues: [] };
}

/** Parse Pandoc's `{#id .class key="value"}` attributes at an exact offset. */
export function parseAttributes(text: string, offset: number): ParsedAttributes | null {
    if (text[offset] !== '{') {
        return null;
    }

    const attributes = createEmptyAttributes();
    let cursor = skipSpacing(text, offset + 1);
    while (cursor < text.length && text[cursor] !== '}') {
        const next = readAttribute(text, cursor, attributes);
        if (next === null) {
            return null;
        }
        cursor = skipSpacing(text, next);
    }
    return text[cursor] === '}' ? { attributes, end: cursor + 1 } : null;
}

function skipSpacing(text: string, offset: number): number {
    return offset + (text.slice(offset).match(ATTRIBUTE_SPACING)?.[0].length ?? 0);
}

function readAttribute(
    text: string,
    offset: number,
    attributes: ElementAttributes
): number | null {
    const remaining = text.slice(offset);
    const identifier = remaining.match(ATTRIBUTE_IDENTIFIER);
    if (identifier) {
        attributes.id = identifier[1];
        return offset + identifier[0].length;
    }
    const className = remaining.match(ATTRIBUTE_CLASS);
    if (className) {
        attributes.classes.push(className[1]);
        return offset + className[0].length;
    }
    const key = remaining.match(ATTRIBUTE_KEY);
    if (key) {
        const value = readValue(text, offset + key[0].length);
        applyKeyValue(attributes, key[1], value.value);
        return value.end;
    }
    if (remaining.startsWith('-')) {
        attributes.classes.push('unnumbered');
        return offset + 1;
    }
    return null;
}

function applyKeyValue(attributes: ElementAttributes, key: string, value: string): void {
    if (key === 'id') {
        attributes.id = value;
    } else if (key === 'class') {
        attributes.classes.push(...value.split(/\s+/).filter(Boolean));
    } else {
        attributes.keyValues.push([key, value]);
    }
}

function readValue(text: string, offset: number): { value: string; end: number } {
    const quote = text[offset];
    if (quote === '"' || quote === '\'') {
        const quoted = readQuotedValue(text, offset, quote);
        if (quoted) {
            return quoted;
        }
    }
    let end = offset;
    let value = '';
    while (end < text.length && !/[ \t\n\r}]/.test(text[end])) {
        if (text[end] === '\\' && /[^\p{L}\p{N}\s]/u.test(text[end + 1] ?? '')) {
            end++;
        }
        value += text[end];
        end++;
    }
    return { value, end };
}

function readQuotedValue(
    text: string,
    offset: number,
    quote: string
): { value: string; end: number } | null {
    // Pandoc's quotes never open before a space.
    if (/\s/.test(text[offset + 1] ?? '')) {
        return null;
    }
    let value = '';
    for (let cursor = offset + 1; cursor < text.length; cursor++) {
        const character = text[cursor];
        if (character === quote) {
            return { value, end: cursor + 1 };
        }
        if (character === '\\' && /[^\p{L}\p{N}\n]/u.test(text[cursor + 1] ?? '')) {
            cursor++;
            value += text[cursor];
            continue;
        }
        if (character === '\n' && /^[ \t]*(?:\n|$)/.test(text.slice(cursor + 1))) {
            return null;
        }
        value += character === '\n' ? ' ' : character;
    }
    return null;
}
