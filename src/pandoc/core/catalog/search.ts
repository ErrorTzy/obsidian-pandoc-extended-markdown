import { optionNames } from './optionSpecs';
import type { OptionSpec, PandocOptionCatalog } from '../types';

export interface OptionSearchResult {
    option: OptionSpec;
    score: number;
}

/**
 * Words which people look for although no name says them, with the options in the order in which they
 * help most. Fonts, margins and page sizes are variables of templates, or come from a Word template.
 */
const SYNONYMS: Array<{ phrases: string[]; options: string[] }> = [
    { phrases: ['font', 'font size'], options: ['-V', '--reference-doc', '--css', '--epub-embed-font'] },
    { phrases: ['margin'], options: ['-V', '--reference-doc', '--css'] },
    { phrases: ['page size', 'paper size', 'landscape'], options: ['-V', '--reference-doc'] },
    { phrases: ['word template', 'docx template', 'word style'], options: ['--reference-doc'] },
    { phrases: ['contents', 'outline'], options: ['--toc', '--toc-depth'] },
    { phrases: ['citation', 'reference list'], options: ['--citeproc', '--bibliography', '--csl'] },
    { phrases: ['citation style'], options: ['--csl'] },
    { phrases: ['heading number', 'numbered heading'], options: ['--number-sections'] },
    { phrases: ['single file', 'include image'], options: ['--embed-resources'] }
];

/** Finds options by words in any order, with the best matches first. */
export function searchOptions(
    catalog: PandocOptionCatalog,
    query: string,
    limit: number
): OptionSearchResult[] {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) {
        return catalog.options.slice(0, limit).map(option => ({ option, score: 1 }));
    }

    return rank(catalog, option => scoreOption(option, normalizedQuery), limit);
}

export function searchOptionKeys(
    catalog: PandocOptionCatalog,
    query: string,
    limit: number
): OptionSearchResult[] {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) return [];

    return rank(catalog, option => scoreNames(namesOf(option), normalizedQuery), limit);
}

/** The words of a query as they are looked for: without the hyphens of options, and in the singular. */
export function searchWords(query: string): string[] {
    return normalize(query).split(' ').filter(Boolean).map(singular);
}

function rank(
    catalog: PandocOptionCatalog,
    score: (option: OptionSpec) => number,
    limit: number
): OptionSearchResult[] {
    return catalog.options
        .map(option => ({ option, score: score(option) }))
        .filter(result => result.score > 0)
        .sort((a, b) => b.score - a.score || a.option.name.localeCompare(b.option.name))
        .slice(0, limit);
}

function scoreOption(option: OptionSpec, query: string): number {
    const names = namesOf(option);
    const words = searchWords(query);

    return Math.max(
        scoreNames(names, query),
        scoreSynonyms(option, words),
        scoreNameWords(names, words),
        scoreDescription(names, normalize(option.description), query, words)
    );
}

function scoreNames(names: string[], query: string): number {
    return Math.max(...names.map(name => {
        if (name === query) return 100;
        if (name.startsWith(query)) return 80;
        return name.includes(query) ? 60 : 0;
    }));
}

function scoreSynonyms(option: OptionSpec, words: string[]): number {
    const names = optionNames(option);
    return Math.max(0, ...SYNONYMS
        .filter(({ phrases }) => phrases.some(phrase => isAbout(words, phrase.split(' '))))
        .map(({ options }) => options.findIndex(name => names.includes(name)))
        .filter(index => index >= 0)
        .map(index => 79 - index));
}

/** Whether the query has all words of a phrase, of which the user may have typed only the first letters. */
function isAbout(words: string[], phrase: string[]): boolean {
    return phrase.every(part => words.some(word =>
        word === part || (word.length > 2 && part.startsWith(word))));
}

function scoreNameWords(names: string[], words: string[]): number {
    if (names.some(name => words.every(word => name.includes(word)))) return 55;

    const nameWords = names.flatMap(name => name.split(' '));
    return words.every(word => nameWords.some(nameWord => nameWord.includes(word) || isTypo(word, nameWord))) ? 25 : 0;
}

function scoreDescription(names: string[], text: string, query: string, words: string[]): number {
    if (text.includes(query)) return 35;
    return words.every(word => text.includes(word) || names.some(name => name.includes(word))) ? 30 : 0;
}

/** Whether `word` lacks one or two letters of `name`, as in `tmplate`. */
function isTypo(word: string, name: string): boolean {
    if (word.length < 4 || word[0] !== name[0] || name.length - word.length > 2) return false;
    let position = 0;
    for (const letter of name) {
        if (letter === word[position]) position += 1;
    }
    return position === word.length;
}

function namesOf(option: OptionSpec): string[] {
    return [...optionNames(option), option.name].map(normalize);
}

function singular(word: string): string {
    return word.length > 3 ? word.replace(/s$/, '') : word;
}

function normalize(value: string): string {
    return value.toLowerCase().replace(/[\s-]+/g, ' ').trim();
}
