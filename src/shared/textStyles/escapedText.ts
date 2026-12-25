/**
 * Marks characters in rendered text whose source has a backslash before them. Obsidian does not
 * show the backslash, so that `\\^a^` would look like a superscript.
 */
import type { PandocBlockOptions } from '../tables/blockWalker';
import type { ContentPiece } from '../utils/inlineContent';

import { CSS_CLASSES } from '../../core/constants';
import { createFragmentLines } from '../tables/documentTables';
import { changeManyNodes } from '../utils/documentChanges';
import { getInlineContent, isText } from '../utils/inlineContent';
import { findFirstIndex } from '../utils/textSearch';
import { findInlineSources } from './inlineSources';
import { getRenderedTexts, RenderedText } from './renderedText';

/** Characters which the plugin can take for syntax. */
const ESCAPED_SYNTAX = /\\[\^~\-@()[\]{}.#]/;
/** These only matter in the marker of a list. */
const MARKER_CHARACTERS = /[.#)]/;
const MARKER_START = /^\s*\(?(?:#|@[\p{L}\p{N}_-]*|[\p{L}\p{N}]*)$/u;
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const LINK = 'a.internal-link, a.external-link';
const OPAQUE_ELEMENTS = `code, pre, .math, mjx-container, svg, img, button, .footnote-ref, .internal-embed, .${
    CSS_CLASSES.ESCAPED_TEXT}`;
/** The marker of an item or definition, which is a line of a paragraph for Obsidian. */
const RENDERED_MARKER = /^\s*(?:\(?[@#\p{L}\p{N}_-]+[.)]|\(@\)|[:~])\s/u;
/** What Obsidian or the plugin does not show as text. */
const SOURCE_MARKER = /^\s*(?:\[(?:.|![^\]]+)\][+-]?|(?:[Tt]able)?:)\s/;
const BLOCK_ID = /\s\^[A-Za-z0-9-]+\s*$/;

/** A line of text. Only its letters and numbers are the same when it is rendered. */
interface TextLine {
    text: string;
    /** The offsets of its letters and numbers. */
    words: number[];
    /** Identifies a line and its source. */
    key: string;
    /** Where the line starts in the text around it. */
    start: number;
}

interface SourceLine extends TextLine {
    /** Offsets of characters after a backslash. */
    escapes: number[];
    /** Offsets which are not in the rendered text, such as those of `~~`. */
    hidden: Set<number>;
    isTaken?: boolean;
}

export function mayContainEscapedSyntax(source: string): boolean {
    return source.includes('\\') && ESCAPED_SYNTAX.test(source);
}

/** Mark the text of an element, which shows the given part of a document and its footnotes. */
export function markEscapedBlocks(element: HTMLElement, source: string, options: PandocBlockOptions): void {
    if (mayContainEscapedSyntax(source)) {
        const sources = findInlineSources(createFragmentLines(source.split('\n')), options);
        markEscapedText(element, [
            ...sources.filter(({ isNote }) => !isNote),
            ...sources.filter(({ isNote }) => isNote)
        ].map(({ text }) => text));
    }
}

/** Mark the text of an element, which shows the given inline sources in about their order. */
export function markEscapedText(element: HTMLElement, sources: readonly string[]): void {
    if (!sources.some(mayContainEscapedSyntax)) {
        return;
    }
    const texts = sources.map(source =>
        getRenderedTexts(source).map(rendered => readSourceLines(rendered, source)));
    // Obsidian shows inline footnotes after all other text.
    const takeSource = createSourceMatcher(
        [...texts.map(([lines]) => lines), ...texts.flatMap(([, ...notes]) => notes)].flat());
    const marked = getInlineContent(element, {
        isOpaque: child => child.matches(OPAQUE_ELEMENTS),
        hasBrackets: child => child.matches(LINK)
    }).flatMap(pieces => splitLines(pieces.map(({ text }) => text).join('')).flatMap(line => {
        const match = takeSource(line);
        return match
            ? findMarkedText(match.line, match.source).flatMap(offset => getPosition(pieces, match.line.start + offset))
            : [];
    }));
    changeManyNodes(element, marked.length, () => {
        // From the end, because each change splits a text node.
        marked.reverse().forEach(({ node, offset }) => markCharacter(node, offset));
    });
}

/**
 * Whether a paragraph has a line which would start with the marker of a list, if there was no
 * backslash in it.
 */
export function startsWithEscapedMarker(paragraph: Element): boolean {
    return Array.from(paragraph.querySelectorAll(`.${CSS_CLASSES.ESCAPED_TEXT}`)).some(mark => {
        let text = '';
        for (let node = mark.previousSibling; node && node.nodeName !== 'BR'; node = node.previousSibling) {
            text = (node.textContent ?? '') + text;
        }
        return MARKER_START.test(text.slice(text.lastIndexOf('\n') + 1));
    });
}

function splitLines(text: string): TextLine[] {
    let start = 0;
    return text.split('\n').map(line => {
        const result = readLine(line, start);
        start += line.length + 1;
        return result;
    });
}

function readLine(text: string, start: number): TextLine {
    const words: number[] = [];
    let key = '';
    let offset = 0;
    for (const character of text) {
        if (WORD_CHARACTER.test(character)) {
            words.push(offset);
            key += character;
        }
        offset += character.length;
    }
    return { text, words, key: key || text.trim(), start };
}

/** Read a line again without some of its text. */
function cutLine<T extends TextLine>(line: T, from: number, to = line.text.length): T {
    return { ...line, ...readLine(line.text.slice(from, to), line.start + from) };
}

function readSourceLines({ text, offsets }: RenderedText, source: string): SourceLine[] {
    const isEscaped = (index: number): boolean =>
        source[offsets[index] - 1] === '\\' && offsets[index - 1] !== offsets[index] - 1;
    return splitLines(text).map(line => {
        const escapes: number[] = [];
        const hidden = new Set<number>();
        for (let index = 0; index < line.text.length; index++) {
            if (isEscaped(line.start + index)) {
                if (ESCAPED_SYNTAX.test(`\\${line.text[index]}`) && mayBeSyntax(line.text, index)) {
                    escapes.push(line.start + index);
                }
            } else if (line.text.startsWith('~~', index) && !isEscaped(line.start + index + 1)) {
                hidden.add(line.start + index).add(line.start + ++index);
            }
        }
        return { ...line, escapes, hidden };
    });
}

function mayBeSyntax(line: string, index: number): boolean {
    return !MARKER_CHARACTERS.test(line[index]) || MARKER_START.test(line.slice(0, index));
}

/** Take each line of the source once, for the first text with the same words. */
function createSourceMatcher(
    sources: readonly SourceLine[]
): (line: TextLine) => { line: TextLine; source: SourceLine } | null {
    const candidates = new Map<string, Array<{ source: SourceLine; shown: SourceLine }>>();
    const add = (source: SourceLine, shown: SourceLine): void => {
        const sameWords = candidates.get(shown.key);
        if (sameWords) {
            sameWords.push({ source, shown });
        } else {
            candidates.set(shown.key, [{ source, shown }]);
        }
    };
    for (const source of sources) {
        add(source, source);
        const from = source.text.match(SOURCE_MARKER)?.[0].length ?? 0;
        const to = source.text.search(BLOCK_ID);
        if (from > 0 || to >= from) {
            add(source, cutLine(source, from, to < 0 ? undefined : to));
        }
    }
    const take = (line: TextLine): { line: TextLine; source: SourceLine } | null => {
        const sameWords = candidates.get(line.key) ?? [];
        while (sameWords[0]?.source.isTaken) {
            sameWords.shift();
        }
        const [found] = sameWords;
        if (!found) {
            return null;
        }
        found.source.isTaken = true;
        return { line, source: found.shown };
    };
    return line => {
        if (line.key === '') {
            return null;
        }
        const marker = line.text.match(RENDERED_MARKER)?.[0].length;
        return take(line) ?? (marker === undefined ? null : take(cutLine(line, marker)));
    };
}

/** Find the characters in a line which stand between the same words as those of the source. */
function findMarkedText(line: TextLine, source: SourceLine): number[] {
    return source.escapes.flatMap(escape => {
        const offset = escape - source.start;
        const character = source.text[offset];
        if (offset < 0 || character === undefined) {
            return [];
        }
        const word = findFirstIndex(source.words, offset);
        const inSource = findBetweenWords(source, word, character)
            .filter(position => !source.hidden.has(source.start + position));
        const inLine = findBetweenWords(line, word, character);
        return inSource.length === inLine.length ? [inLine[inSource.indexOf(offset)]] : [];
    });
}

/** Find a character before the word at an index, and after the one before that. */
function findBetweenWords({ text, words }: TextLine, word: number, character: string): number[] {
    const start = word > 0 ? words[word - 1] + 1 : 0;
    const end = words[word] ?? text.length;
    const found: number[] = [];
    for (let offset = start; offset < end; offset++) {
        if (text[offset] === character) {
            found.push(offset);
        }
    }
    return found;
}

function getPosition(pieces: readonly ContentPiece[], offset: number): Array<{ node: Text; offset: number }> {
    let start = 0;
    for (const { node, text } of pieces) {
        if (offset < start + text.length) {
            return isText(node) ? [{ node, offset: offset - start }] : [];
        }
        start += text.length;
    }
    return [];
}

function markCharacter(node: Text, offset: number): void {
    const character = offset > 0 ? node.splitText(offset) : node;
    if (character.length > 1) {
        character.splitText(1);
    }
    const mark = document.createElement('span');
    mark.className = CSS_CLASSES.ESCAPED_TEXT;
    character.replaceWith(mark);
    mark.append(character);
}
