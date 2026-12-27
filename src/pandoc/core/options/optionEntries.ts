import { optionNames } from '../catalog/optionSpecs';
import { searchOptions, searchWords } from '../catalog/search';
import { isUsedFor, OPTION_INFO } from './optionInfo';
import { findOptionRows, longOptionName, namedValueKey, readNamedValue, removeRows } from './optionRows';
import { KNOWN_VARIABLES } from './knownVariables';
import type { FileType } from '../export/fileTypes';
import type { OptionSpec, PandocOptionCatalog, ProfileDraft, ProfileOptionRow } from '../types';
import type { KnownVariable } from './knownVariables';
import type { OptionCategory, OptionInfo } from './optionInfo';

/** What “All options” lists: an option of Pandoc, or a variable or property which is known by name. */
export interface OptionEntry extends OptionInfo {
    /** The option, and the variable if there is one: `--variable papersize`. */
    id: string;
    /** The long name of the option. */
    option: string;
    variable?: string;
    /** All names of the option, such as `-N`. */
    flags: string[];
    spec: OptionSpec;
    /** The values to choose from, if there are no others. */
    values?: string[];
    /** Whether the option can be there several times. */
    isRepeatable: boolean;
    /** Whether the option is on or off. */
    isSwitch: boolean;
}

export const CATEGORIES: Array<{ id: Exclude<OptionCategory, 'old' | 'print'>; name: string }> = [
    { id: 'document', name: 'Document' },
    { id: 'layout', name: 'Layout' },
    { id: 'citations', name: 'Citations' },
    { id: 'images', name: 'Images' },
    { id: 'filters', name: 'Filters' },
    { id: 'advanced', name: 'Advanced' }
];

/** These have rows of their own in the line about the files. */
const FILE_OPTIONS = ['--from', '--to', '--output'];
/** What the search finds later, as few people need it. */
const RARE_CATEGORIES: OptionCategory[] = ['old', 'print'];
const MAX_RESULTS = 40;
/** The score of an option which has the words in what is written for it here. More is worse. */
const OWN_TEXT_SCORE = 1;

/** All options of the catalog except for those of the files. What most people need comes first. */
export function listOptionEntries(catalog: PandocOptionCatalog): OptionEntry[] {
    const specs = new Map<string, OptionSpec>();
    const flags = new Map<string, string[]>();
    for (const spec of catalog.options) {
        const option = longOptionName(catalog, spec.key);
        // The manual lists some options twice, as `-M` and `--metadata` take their value in other ways.
        if (!specs.has(option) || optionNames(spec).includes(option)) specs.set(option, spec);
        flags.set(option, [...(flags.get(option) ?? []), ...optionNames(spec)]);
    }
    return [
        ...KNOWN_VARIABLES.flatMap(known => {
            const spec = specs.get(known.option);
            return spec ? [createVariableEntry(known, spec)] : [];
        }),
        ...[...specs].filter(([option]) => !FILE_OPTIONS.includes(option))
            .sort(([a], [b]) => optionRank(a) - optionRank(b))
            .map(([option, spec]) => createEntry(option, spec))
    ].map(entry => ({ ...entry, flags: flags.get(entry.option)! }));
}

/** The entry to which a row belongs, or nothing if Pandoc does not know the option. */
export function findEntry(
    entries: OptionEntry[],
    catalog: PandocOptionCatalog,
    row: ProfileOptionRow
): OptionEntry | undefined {
    const option = longOptionName(catalog, row.key);
    const candidates = entries.filter(entry => entry.option === option);
    return candidates.find(({ variable }) => variable && readNamedValue(row.value, variable) !== undefined) ??
        candidates.find(({ variable }) => !variable);
}

/** The rows of an entry. Rows of known variables do not belong to the option `--variable` itself. */
export function rowsOfEntry(
    draft: ProfileDraft,
    entry: OptionEntry,
    entries: OptionEntry[],
    catalog: PandocOptionCatalog
): ProfileOptionRow[] {
    return findOptionRows(draft, catalog, entry.option).filter(row => findEntry(entries, catalog, row) === entry);
}

/** The value as people see it: that of the variable, if the entry is one. */
export function readEntryValue(entry: OptionEntry, row: ProfileOptionRow): string {
    return entry.variable ? readNamedValue(row.value, entry.variable) ?? '' : row.value;
}

/** The text of a row for a value of the entry. */
export function entryRowValue(entry: OptionEntry, value: string): string {
    return entry.variable ? `${entry.variable}=${value}` : value;
}

export function isSwitchedOn(row: ProfileOptionRow): boolean {
    return row.value.trim() !== 'false';
}

/** Switches an option. One which is on without a row needs one to be off, and others lose theirs. */
export function switchOption(draft: ProfileDraft, entry: OptionEntry, rows: ProfileOptionRow[], isOn: boolean): void {
    removeRows(draft, rows);
    const isOnAnyway = isStandardOn(entry);
    if (isOn === isOnAnyway) return;
    const needsValue = !isOn || !entry.spec.valueAlternatives && entry.spec.valueKind !== 'none';
    draft.optionRows.push({ key: entry.option, value: needsValue ? String(isOn) : '' });
}

export function isStandardOn({ isSwitch, standard }: OptionEntry): boolean {
    return isSwitch && standard === 'On';
}

/** Finds entries by plain words, or by the start of a flag. The most useful ones for the file come first. */
export function searchEntries(
    entries: OptionEntry[],
    catalog: PandocOptionCatalog,
    query: string,
    type: FileType
): OptionEntry[] {
    const text = query.trim();
    const isFlag = text.startsWith('-');
    const words = searchWords(text);
    if (words.length === 0) return [];
    // Also knows words of the manual, and names with missing letters.
    const others = searchOptions(catalog, text, MAX_RESULTS)
        .map(({ option }) => longOptionName(catalog, option.key));

    return entries
        .map(entry => {
            const score = isFlag ? scoreFlag(entry, text) : scoreWords(entry, words, others);
            return { entry, score: score + (isUsedFor(entry.usedFor, type) ? 0 : 1.5), group: searchGroup(entry, score) };
        })
        .filter(({ score }) => score < Infinity)
        .sort((a, b) => a.group - b.group || a.score - b.score)
        .slice(0, MAX_RESULTS)
        .map(({ entry }) => entry);
}

/**
 * Who types the name of an option, or a word which is written for it here, means that one, whatever the
 * file is. So it comes before the options whose text in the manual only has the words. What few
 * people need comes last.
 */
function searchGroup(entry: OptionEntry, score: number): number {
    if (RARE_CATEGORIES.includes(entry.category)) return 2;
    return score > OWN_TEXT_SCORE ? 1 : 0;
}

/** A known option whose name is almost the one which was typed. */
export function findSimilarOption(entries: OptionEntry[], name: string): OptionEntry | undefined {
    if (name.length < 5) return undefined;
    const ranked = entries
        .filter(({ variable }) => !variable)
        .map(entry => ({ entry, distance: editDistance(entry.option, name) }))
        .sort((a, b) => a.distance - b.distance);
    return ranked[0]?.distance <= Math.max(1, Math.floor(name.length / 5)) ? ranked[0].entry : undefined;
}

/** The options are in a useful order in `OPTION_INFO`. Those of a newer Pandoc come last. */
function optionRank(option: string): number {
    const index = Object.keys(OPTION_INFO).indexOf(option);
    return index < 0 ? Object.keys(OPTION_INFO).length : index;
}

function createEntry(option: string, spec: OptionSpec): Omit<OptionEntry, 'flags'> {
    const known = OPTION_INFO[option];
    const isSwitch = isSwitchSpec(spec);
    return {
        ...(known ?? { category: 'advanced', name: option, description: spec.description }),
        id: option,
        option,
        spec,
        isSwitch,
        isRepeatable: spec.repeatable === true
    };
}

function createVariableEntry(known: KnownVariable, spec: OptionSpec): Omit<OptionEntry, 'flags'> {
    return {
        ...known,
        id: `${known.option} ${known.variable}`,
        category: OPTION_INFO[known.option]?.category ?? 'advanced',
        spec,
        isSwitch: false,
        isRepeatable: false
    };
}

/** Whether an option takes nothing but `true` and `false`. */
function isSwitchSpec({ valueKind, valuePlaceholder, valueAlternatives }: OptionSpec): boolean {
    if (!valueAlternatives) return valueKind === 'none' || valuePlaceholder === 'BOOLEAN';
    return valueAlternatives.every(({ id }) => id === 'none' || id === 'BOOLEAN');
}

function scoreFlag({ option, variable, flags }: OptionEntry, text: string): number {
    const [name, value = ''] = text.split(/[\s=]+/);
    if (flags.includes(name) && name !== option) return variable ? 1.5 : 1;
    if (!option.startsWith(name)) return Infinity;
    if (value && !variable?.toLowerCase().startsWith(namedValueKey(value).toLowerCase())) return variable ? Infinity : 2;
    return option === name ? (variable ? 1.5 : 1) : 2;
}

function scoreWords({ option, variable, ...info }: OptionEntry, words: string[], others: string[]): number {
    const name = info.name.toLowerCase();
    if (words.every(word => hasWord(name, word))) return 0;
    const text = [name, option, variable, info.description, info.words].join(' ').toLowerCase();
    if (words.every(word => hasWord(text, word))) return OWN_TEXT_SCORE;
    const index = variable ? -1 : others.indexOf(option);
    return index < 0 ? Infinity : OWN_TEXT_SCORE + 0.1 + index / MAX_RESULTS;
}

/** Whether a word of the text starts like this. */
function hasWord(text: string, word: string): boolean {
    return ` ${text.replace(/[^\p{L}\p{N}.:]+/gu, ' ')}`.includes(` ${word}`);
}

function editDistance(a: string, b: string): number {
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let row = 1; row <= a.length; row += 1) {
        const current = [row];
        for (let column = 1; column <= b.length; column += 1) {
            const cost = a[row - 1] === b[column - 1] ? 0 : 1;
            current.push(Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost));
        }
        previous = current;
    }
    return previous[b.length];
}
