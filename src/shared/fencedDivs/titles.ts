import type { FencedDivAttributes, FencedDivTitles } from '../types/fencedDivTypes';

const DEFAULT_TITLE = 'Div';
const NUMBER_PLACEHOLDER = '&';
const PLACEHOLDER_DOT_TOKEN = 'PEMPLACEHOLDERDOT';
const NUMBERING_ESCAPE_CLASSES = new Set(['no-num', 'unnumbered']);
/** ASCII, Latin-1, general, CJK, and fullwidth punctuation. The Lua filter has the same ranges. */
const TITLE_PUNCTUATION =
    /[\s!-/:-@[-`{-\xBF\u2000-\u206F\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]+/g;
const WORD_START = /(^|[^\p{L}\p{N}'])(\p{L})/gu;

/** Where a number is in a title, and how many parts it has. */
interface PlaceholderGroup {
    start: number;
    end: number;
    depth: number;
}

/** The last number of each type of div. A number such as `1.2` has several parts. */
export type FencedDivTypeCounters = Map<string, number[]>;

/** Create the titles of a div, and count it if its title has a placeholder such as `&` or `&.&`. */
export function createFencedDivTitles(
    title: string,
    classes: string[],
    counters: FencedDivTypeCounters
): FencedDivTitles {
    const placeholder = classes.some(isNumberingEscapeClass) ? undefined : findFirstPlaceholderGroup(title);
    const referenceText = placeholder
        ? renderNumberedTitle(title, placeholder,
            advanceCounter(counters, getTypeKey(getTitleStem(title, placeholder)), placeholder.depth))
        : unescapeAmpersands(title) || getClassTitle(classes);
    const hasBlockTitle = title !== '' || classes.some(className => !isFencedDivControlClass(className));
    return { referenceText, blockTitleText: hasBlockTitle ? referenceText : '' };
}

export function getFencedDivTitle(attributes: FencedDivAttributes): string {
    return (attributes.keyValues.get('title') ?? '').trim();
}

function getClassTitle(classes: string[]): string {
    const firstClass = classes.find(className => !isFencedDivControlClass(className));
    return (firstClass && humanizeClassName(firstClass)) || DEFAULT_TITLE;
}

export function isFencedDivControlClass(className: string): boolean {
    return isNumberingEscapeClass(className) || isPlaceholderOnlyTitle(humanizeClassName(className));
}

export function synthesizeFencedDivTitleFromClasses(classes: string[]): string {
    const titleClasses = classes.filter(className => !isNumberingEscapeClass(className));
    if (titleClasses.length === 0) {
        return '';
    }

    const titleParts = titleClasses.map(className => humanizeClassName(className));
    const placeholderIndex = titleParts.findIndex(part => Boolean(findFirstPlaceholderGroup(part)));
    if (placeholderIndex < 0) {
        return titleParts[0] || '';
    }

    if (!isPlaceholderOnlyTitle(titleParts[placeholderIndex] || '')) {
        return titleParts[placeholderIndex] || '';
    }

    const titleIndex = titleParts.findIndex(part => !isPlaceholderOnlyTitle(part));
    if (titleIndex < 0) {
        return titleParts[placeholderIndex] || '';
    }

    const placeholder = titleParts[placeholderIndex] || '';
    const title = titleParts[titleIndex] || '';
    return placeholderIndex < titleIndex
        ? `${placeholder} ${title}`
        : `${title} ${placeholder}`;
}

/** Titles with the same words are counted together. */
function getTypeKey(titleStem: string): string {
    return titleStem
        .toLowerCase()
        .replace(TITLE_PUNCTUATION, '-')
        .replace(/^-+|-+$/g, '') || DEFAULT_TITLE.toLowerCase();
}

function humanizeClassName(className: string): string {
    return preservePlaceholderDots(className)
        .replace(/[_:-]+/g, ' ')
        .replace(/\./g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(new RegExp(PLACEHOLDER_DOT_TOKEN, 'g'), '.')
        .replace(WORD_START, (_match, before: string, letter: string) => before + letter.toUpperCase());
}

function isNumberingEscapeClass(className: string): boolean {
    return NUMBERING_ESCAPE_CLASSES.has(className.toLowerCase());
}

/** Get the title without its number. */
function getTitleStem(title: string, { start, end }: PlaceholderGroup): string {
    return unescapeAmpersands(`${title.slice(0, start)}${title.slice(end)}`);
}

/** Count a div, whose parts below the counted one start again. */
function advanceCounter(counters: FencedDivTypeCounters, typeKey: string, depth: number): number[] {
    const previous = counters.get(typeKey) ?? [];
    const parts = Array.from({ length: depth }, (_, index) =>
        index < depth - 1 ? previous[index] || 1 : (previous[index] ?? 0) + 1);
    counters.set(typeKey, parts);
    return parts;
}

function renderNumberedTitle(title: string, { start, end }: PlaceholderGroup, numberParts: number[]): string {
    return unescapeAmpersands(`${title.slice(0, start)}${numberParts.join('.')}${title.slice(end)}`);
}

function preservePlaceholderDots(value: string): string {
    let result = '';
    for (let index = 0; index < value.length; index++) {
        const char = value[index];
        result += char === '.' &&
            value[index - 1] === NUMBER_PLACEHOLDER &&
            value[index + 1] === NUMBER_PLACEHOLDER
            ? PLACEHOLDER_DOT_TOKEN
            : char;
    }
    return result;
}

function isPlaceholderOnlyTitle(value: string): boolean {
    const placeholderGroup = findFirstPlaceholderGroup(value);
    return Boolean(placeholderGroup && placeholderGroup.start === 0 && placeholderGroup.end === value.length);
}

function findFirstPlaceholderGroup(value: string): PlaceholderGroup | undefined {
    let escaped = false;

    for (let index = 0; index < value.length; index++) {
        const char = value[index];

        if (escaped) {
            escaped = false;
            continue;
        }

        if (char === '\\') {
            escaped = true;
            continue;
        }

        if (char !== NUMBER_PLACEHOLDER) {
            continue;
        }

        let end = index + 1;
        let depth = 1;
        while (
            value[end] === '.' &&
            value[end + 1] === NUMBER_PLACEHOLDER
        ) {
            depth++;
            end += 2;
        }

        return { start: index, end, depth };
    }

    return undefined;
}

function unescapeAmpersands(value: string): string {
    return value.replace(/\\&/g, '&');
}
