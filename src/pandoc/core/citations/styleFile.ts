/** What a .csl file says about itself. */
export interface StyleFile {
    title: string;
    /** The language of the words which it adds, such as `zh-CN`, if the note has none. */
    language?: string;
    /**
     * The style to which it only refers, such as `elsevier-harvard`. Pandoc would download that one,
     * so that exports do not use such a file.
     */
    parent?: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

/** Reads a citation style, or returns nothing if the text is none. */
export function readStyleFile(text: string): StyleFile | undefined {
    const xml = text.replace(/<!--[\s\S]*?-->/g, '');
    const root = /^\s*(?:<\?[^>]*\?>\s*)*<(?:\w+:)?style\b([^>]*)>/.exec(xml)?.[1];
    if (!root?.includes('http://purl.org/net/xbiblio/csl')) return undefined;

    const parent = Array.from(xml.matchAll(/<link\b[^>]*>/g), ([link]) => link)
        .find(link => readAttribute(link, 'rel') === 'independent-parent');
    const parentUrl = parent && readAttribute(parent, 'href');
    if (!parentUrl && !/<citation\b/.test(xml)) return undefined;

    return {
        title: decode(/<title\b[^>]*>([\s\S]*?)<\/title>/.exec(xml)?.[1] ?? '').replace(/\s+/g, ' ').trim(),
        language: readAttribute(root, 'default-locale'),
        parent: parentUrl?.replace(/^.*\//, '')
    };
}

function readAttribute(tag: string, name: string): string | undefined {
    const [, , value] = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(tag) ?? [];
    return value === undefined ? undefined : decode(value);
}

function decode(text: string): string {
    return text
        .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, '$1')
        .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (entity, decimal?: string, hex?: string, name?: string) => {
            if (name) return ENTITIES[name] ?? entity;
            const code = decimal ? parseInt(decimal, 10) : parseInt(hex!, 16);
            return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
        });
}
