/** Reads the lines which start and end fenced divs, like Pandoc or as the shorthand of this plugin. */
import type { PandocTableAttributes } from '../tables/types';
import type { FencedDivAttributes } from '../types/fencedDivTypes';

import { parseTableAttributes } from '../tables/tableAttributes';
import { synthesizeFencedDivTitleFromClasses } from '../utils/fencedDivReferenceMetadata';
import { getInlineText } from '../utils/inlineText';

const OPENING_FENCE = /^:{3,}(.*)$/;
const CLOSING_FENCE = /^:{3,}[ \t]*$/;
const TRAILING_COLONS = /^[ \t]*:*[ \t]*$/;
const TRAILING_VISUAL_COLONS = /[ \t]+:+[ \t]*$/;
const UNBRACED_CLASS = /^(\S+)(?:[ \t]+:+)?$/;
const TITLE_CLASS = /^title=(.+)$/;
/** What a word of the shorthand can be. */
const SHORTHAND_ID = /^#([^\s@,=]+)$/;
const SHORTHAND_KEY_VALUE = /^([A-Za-z:][A-Za-z0-9_:.-]*)=(.*)$/;
const SHORTHAND_CLASS = /^(?!:+$)[^\s#={},]+$/;
const HTML_BLOCK_TAGS = new Set([
    'address', 'article', 'aside', 'base', 'basefont', 'blockquote', 'body',
    'caption', 'center', 'col', 'colgroup', 'dd', 'details', 'dialog', 'dir',
    'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
    'frame', 'frameset', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header',
    'hr', 'html', 'iframe', 'legend', 'li', 'link', 'main', 'menu', 'menuitem',
    'nav', 'noframes', 'ol', 'optgroup', 'option', 'p', 'param', 'search',
    'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
    'title', 'tr', 'track', 'ul'
]);

interface FencedDivParserSettings {
    enableReadableFencedDivSyntax?: boolean;
}

/** Whether a line ends the innermost open div. */
export function isFencedDivClosing(lineText: string): boolean {
    return CLOSING_FENCE.test(lineText);
}

export function allowsFencedDivOpeningAfterLine(lineText: string): boolean {
    const trimmedLine = lineText.trim();
    if (!trimmedLine) {
        return true;
    }

    return isAtxHeading(trimmedLine) ||
        isThematicBreak(trimmedLine) ||
        isSingleLineHtmlBlock(trimmedLine);
}

/** Parse a line which can start a div, and give the div a title made of its classes if it has none. */
export function parseFencedDivOpening(
    lineText: string,
    settings?: FencedDivParserSettings
): FencedDivAttributes | null {
    const text = lineText.match(OPENING_FENCE)?.[1];
    const attributes = text?.trim() ? parseAttributes(text, settings) : null;
    if (!attributes) {
        return null;
    }
    const { classes, keyValues } = attributes;
    const title = keyValues.has('title') ? null : synthesizeFencedDivTitleFromClasses(classes);
    if (title) {
        keyValues.set('title', title);
    }
    return attributes;
}

/** Parse what follows the colons of an opening. */
function parseAttributes(text: string, settings?: FencedDivParserSettings): FencedDivAttributes | null {
    const native = parsePandocAttributes(text.trim());
    if (settings?.enableReadableFencedDivSyntax === false) {
        return native;
    }
    if (native || !/^[ \t]/.test(text)) {
        return readTitleClass(native) ?? native;
    }

    // Other lines are text for Pandoc, of which the Lua filter only gets what they show.
    const shorthand = getInlineText(text.trim()).replace(TRAILING_VISUAL_COLONS, '').trim();
    return parseBracesBeforeTitle(shorthand) ??
        parseBracesAfterTitle(shorthand) ??
        parseWords(shorthand);
}

/** Pandoc reads other braces, if they have no spaces, as the name of a class like any word. */
function parsePandocAttributes(text: string): FencedDivAttributes | null {
    const braced = parseTableAttributes(text, 0);
    if (braced) {
        return TRAILING_COLONS.test(text.slice(braced.end)) ? createAttributes(braced.attributes) : null;
    }
    const className = text.match(UNBRACED_CLASS)?.[1];
    return className ? { classes: [className], keyValues: new Map() } : null;
}

function createAttributes({ id, classes, keyValues }: PandocTableAttributes, title?: string): FencedDivAttributes {
    const attributes: FencedDivAttributes = { id: id || undefined, classes, keyValues: new Map() };
    keyValues.forEach(([key, value]) => addKeyValue(attributes, key, value));
    if (title) {
        addKeyValue(attributes, 'title', title);
    }
    return attributes;
}

/** Of attributes with the same name, the first counts for Pandoc. */
function addKeyValue({ keyValues }: FencedDivAttributes, key: string, value: string): void {
    if (!keyValues.has(key)) {
        keyValues.set(key, value);
    }
}

/** Pandoc reads `::: title="name"` as a class with that text, which is meant as a title. */
function readTitleClass(attributes: FencedDivAttributes | null): FencedDivAttributes | null {
    const title = attributes?.classes.length === 1
        ? TITLE_CLASS.exec(attributes.classes[0])?.[1]
        : undefined;
    return title === undefined
        ? null
        : { classes: [], keyValues: new Map([['title', unquoteText(title)]]) };
}

function isAtxHeading(lineText: string): boolean {
    return /^#{1,6}(?:[ \t]+|$)/.test(lineText);
}

function isThematicBreak(lineText: string): boolean {
    return /^(?:\*[ \t]*){3,}$/.test(lineText) ||
        /^(?:-[ \t]*){3,}$/.test(lineText) ||
        /^(?:_[ \t]*){3,}$/.test(lineText);
}

function isSingleLineHtmlBlock(lineText: string): boolean {
    const match = lineText.match(/^<([A-Za-z][A-Za-z0-9-]*)(?:\s[^>]*)?>.*<\/\1>$/);
    return Boolean(match?.[1] && HTML_BLOCK_TAGS.has(match[1].toLowerCase()));
}

/** Parse a shorthand like `::: {.theorem #a} Title`. */
function parseBracesBeforeTitle(text: string): FencedDivAttributes | null {
    const braced = parseTableAttributes(text, 0);
    const title = braced && text.slice(braced.end).trim();
    return title ? createAttributes(braced.attributes, title) : null;
}

/** Parse a shorthand like `::: Title {.theorem #a}`. */
function parseBracesAfterTitle(text: string): FencedDivAttributes | null {
    for (let start = text.indexOf('{', 1); start >= 0; start = text.indexOf('{', start + 1)) {
        const braced = parseTableAttributes(text, start);
        if (braced?.end === text.length) {
            return createAttributes(braced.attributes, text.slice(0, start).trim());
        }
    }
    return null;
}

/** Parse a shorthand like `::: Theorem #a title="Title"`, whose other words are classes. */
function parseWords(text: string): FencedDivAttributes | null {
    const words = splitWords(text);
    if (!words || words.length === 0) {
        return null;
    }
    const attributes: FencedDivAttributes = { id: undefined, classes: [], keyValues: new Map() };
    for (const word of words) {
        const id = word.match(SHORTHAND_ID)?.[1];
        const keyValue = word.match(SHORTHAND_KEY_VALUE);
        if (id) {
            attributes.id = id;
        } else if (keyValue) {
            addKeyValue(attributes, keyValue[1], unquoteText(keyValue[2]));
        } else if (SHORTHAND_CLASS.test(word)) {
            attributes.classes.push(word);
        } else {
            return null;
        }
    }
    return attributes;
}

/** Split a text at spaces which are not in quotes. */
function splitWords(text: string): string[] | null {
    const words = text.match(/(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s"'])+|["']/g);
    return words?.some(word => word === '"' || word === "'") ? null : words;
}

/**
 * Remove quotes around a value, and the backslashes in them. Markdown has read the escapes of
 * the text before, but `\\&` still stands for an ampersand which is no number.
 */
function unquoteText(value: string): string {
    const quoted = value.replace(/\\&/g, '\\\\&');
    return quoted.length > 1 && /^(["']).*\1$/.test(quoted)
        ? quoted.slice(1, -1).replace(/\\([\s\S])/g, '$1')
        : quoted;
}
