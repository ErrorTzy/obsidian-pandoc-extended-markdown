import { extname } from '../utils/pathUtils';

/** The sources in a file by their keys, each with the text which a reference to it can show. */
export type Bibliography = Map<string, string>;

export type YamlParser = (text: string) => unknown;

/** Fields which no style shows, but which can be long and have any characters. */
const HIDDEN_FIELDS = /^(?:abstract|annotat(?:ion|e)|annote|comments?|custom|file|keywords?|note|timestamp|x-.*)$/i;
const ENTRY_OR_COMMENT = /@|%[^\n]*/g;
const ENTRY_HEAD = /\s*([a-z]+)\s*(?=\{)/iy;
const ENTRY_KEY = /\{\s*([^\s{}(),"#%=\\]+)\s*,/y;
const FIELD_NAME = /[\s,]*([^\s{}(),"#%=\\]+)\s*=\s*/y;

/**
 * Reads a list of sources, or returns nothing if it is not surely understood. Pandoc knows more
 * formats and says itself what is wrong with a file, so nothing may be said about its content then.
 */
export function readBibliographyFile(path: string, text: string, parseYaml: YamlParser): Bibliography | undefined {
    const content = text.replace(/^\ufeff/, '');
    // Then the file has another encoding.
    if (content.includes('\ufffd')) return undefined;

    try {
        switch (extname(path).toLowerCase()) {
            case '.bib':
            case '.bibtex':
            case '.biblatex': return readBibtex(content);
            case '.json': return readReferences(JSON.parse(content));
            case '.yaml':
            case '.yml': return readReferences(parseYaml(content.replace(/^---[ \t]*$|^(?:---|\.\.\.)\s*$(?![\s\S])/gm, '')));
        }
    } catch {
        return undefined;
    }
    return undefined;
}

/** Reads references as CSL has them, in a list or as the property `references` of a note. */
export function readReferences(value: unknown): Bibliography | undefined {
    const { references, items } = isRecord(value) ? value : { references: value, items: undefined };
    const list = references ?? items;
    if (!Array.isArray(list)) return undefined;

    const bibliography: Bibliography = new Map();
    for (const item of list as unknown[]) {
        const id = isRecord(item) ? item.id : undefined;
        if (typeof id !== 'string' && typeof id !== 'number') return undefined;
        bibliography.set(String(id), describeValue(item));
    }
    return bibliography;
}

function readBibtex(text: string): Bibliography | undefined {
    const bibliography: Bibliography = new Map();
    let offset = 0;
    for (;;) {
        ENTRY_OR_COMMENT.lastIndex = offset;
        const start = ENTRY_OR_COMMENT.exec(text)?.[0];
        if (!start) return bibliography;
        offset = ENTRY_OR_COMMENT.lastIndex;
        if (start !== '@') continue;
        const type = matchAt(ENTRY_HEAD, text, offset);
        const end = type && findClosingBrace(text, type.end);
        if (!type || end === undefined) return undefined;

        if (!/^(?:comment|preamble|string)$/i.test(type.groups[0])) {
            const key = matchAt(ENTRY_KEY, text, type.end);
            if (!key) return undefined;
            const { shown, otherKeys } = readFields(text.slice(key.end, end - 1));
            // Pandoc also knows most of the other keys, but not in all files.
            for (const name of [key.groups[0], ...otherKeys]) bibliography.set(name, shown);
        }
        offset = end;
    }
}

function readFields(entry: string): { shown: string; otherKeys: string[] } {
    const shown: string[] = [];
    let otherKeys: string[] = [];
    let offset = 0;
    for (;;) {
        const field = matchAt(FIELD_NAME, entry, offset);
        if (!field) return { shown: shown.join('\n'), otherKeys };
        const [name] = field.groups;
        offset = findValueEnd(entry, field.end);
        const value = entry.slice(field.end, offset).replace(/[{}"]/g, '').trim();
        if (/^ids$/i.test(name)) otherKeys = value.split(/\s*,\s*/).filter(Boolean);
        else if (!HIDDEN_FIELDS.test(name)) shown.push(value);
    }
}

/** The offset of the comma after a value, or the end of the entry. */
function findValueEnd(entry: string, start: number): number {
    let isQuoted = false;
    for (let offset = start; offset < entry.length; offset += 1) {
        const character = entry[offset];
        if (character === '\\') offset += 1;
        else if (character === '{') offset = (findClosingBrace(entry, offset) ?? entry.length) - 1;
        else if (character === '"') isQuoted = !isQuoted;
        else if (character === ',' && !isQuoted) return offset;
    }
    return entry.length;
}

/** The offset after the brace which closes the one at `start`. */
function findClosingBrace(text: string, start: number): number | undefined {
    let depth = 0;
    for (let offset = start; offset < text.length; offset += 1) {
        const character = text[offset];
        if (character === '\\') offset += 1;
        else if (character === '{') depth += 1;
        else if (character === '}') {
            depth -= 1;
            if (depth === 0) return offset + 1;
        }
    }
    return undefined;
}

function matchAt(pattern: RegExp, text: string, offset: number): { groups: string[]; end: number } | undefined {
    pattern.lastIndex = offset;
    const match = pattern.exec(text);
    return match ? { groups: match.slice(1), end: pattern.lastIndex } : undefined;
}

function describeValue(value: unknown): string {
    if (Array.isArray(value)) return value.map(describeValue).join('\n');
    if (isRecord(value)) {
        return Object.entries(value)
            .filter(([name]) => !HIDDEN_FIELDS.test(name))
            .map(([, item]) => describeValue(item))
            .join('\n');
    }
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
