import { END_OF_OPTIONS, readPandocArgs, splitEqualsOption } from '../args/argRows';
import { isCoreOption } from '../catalog/optionSpecs';
import { findEntry, rowsOfEntry } from './optionEntries';
import { longOptionName, removeRows } from './optionRows';
import type { PandocArg } from '../args/argRows';
import type { PandocOptionCatalog, ProfileDraft, ProfileOptionRow } from '../types';
import type { OptionEntry } from './optionEntries';

/** What a typed or pasted command line sets. */
export interface PastedArguments {
    rows: ProfileOptionRow[];
    /** The options which this version of Pandoc does not know. They are also in `rows`. */
    unknown: ProfileOptionRow[];
    /** What is not taken over: the files and formats, which have controls of their own. */
    skipped: string[];
}

/** What the export has without the pasted command. */
export interface PresentOptions {
    draft: ProfileDraft;
    /** The command of the export for this note, which also has what the export adds to the preset. */
    command: string;
}

/**
 * Reads a command as a shell and Pandoc do. Files and formats are left out, and so is what the
 * export has anyway: the command which the dialog shows can be pasted into it, and sets nothing.
 */
export function parsePastedArguments(
    text: string,
    catalog: PandocOptionCatalog,
    present?: PresentOptions
): PastedArguments {
    const pasted = readCommand(text, catalog);
    if (!present) return pasted;

    const rows = [
        ...present.draft.optionRows.map(({ key, value }) => ({ key: longOptionName(catalog, key), value: value.trim() })),
        ...readCommand(present.command, catalog).rows
    ];
    const isNew = (row: ProfileOptionRow) => !rows.some(({ key, value }) => key === row.key && value === row.value);
    return { ...pasted, rows: pasted.rows.filter(isNew), unknown: pasted.unknown.filter(isNew) };
}

function readCommand(text: string, catalog: PandocOptionCatalog): PastedArguments {
    const result: PastedArguments = { rows: [], unknown: [], skipped: [] };
    const args = readPandocArgs(splitCommandLine(text), catalog);
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg.isFile) {
            const isProgram = index === 0 && /(?:^|[\\/])pandoc(?:\.exe)?$/i.test(arg.key);
            if (!isProgram && arg.key !== END_OF_OPTIONS) result.skipped.push(arg.key);
            continue;
        }
        const row = toRow(arg, args[index + 1], catalog);
        if (row.takesNext) index += 1;
        if (arg.spec && isCoreOption(arg.spec)) {
            result.skipped.push(row.key);
            continue;
        }
        result.rows.push({ key: row.key, value: row.value });
        if (!arg.spec) result.unknown.push(result.rows[result.rows.length - 1]);
    }
    return result;
}

/**
 * Who types an option which Pandoc does not know, such as one of a newer version, means the next word
 * as its value. Stored arguments are not read like this, as nothing may change in them.
 */
function toRow(arg: PandocArg, next: PandocArg | undefined, catalog: PandocOptionCatalog) {
    const { key, value } = arg.spec ? arg : splitEqualsOption(arg.key);
    const takesNext = !arg.spec && value === undefined && next?.isFile === true && !next.key.startsWith('-');
    return { key: longOptionName(catalog, key), value: value ?? (takesNext ? next.key : ''), takesNext };
}

/** Puts the rows into a preset, where they replace values of options which can only be there once. */
export function addPastedRows(
    draft: ProfileDraft,
    rows: ProfileOptionRow[],
    entries: OptionEntry[],
    catalog: PandocOptionCatalog
): void {
    for (const row of rows) {
        const entry = findEntry(entries, catalog, row);
        if (entry && !entry.isRepeatable) removeRows(draft, rowsOfEntry(draft, entry, entries, catalog));
        draft.optionRows.push({ ...row });
    }
}

/** How the dialog writes a quote for the Command Prompt of Windows, in a token which has `"` or `%`. */
const CARET_QUOTE = '^"';

/**
 * Knows the quotes which shells and the Command Prompt of Windows read, and the backslash at the end of
 * a line. A backslash only counts before a quote, so that a path of Windows stays.
 */
function splitCommandLine(text: string): string[] {
    const joined = text.replace(/[\\^`]\r?\n/g, ' ');
    const source = joined.includes(CARET_QUOTE) ? removeCarets(joined) : joined;
    const tokens: string[] = [];
    let token: string | undefined;
    let quote = '';
    for (let index = 0; index < source.length; index += 1) {
        const char = source[index];
        const escaped = quote === "'" ? undefined : readEscapedQuote(source, index, quote);
        if (escaped) {
            token = (token ?? '') + escaped.text;
            index += escaped.length - 1;
        } else if (quote ? char === quote : char === '"' || char === "'") {
            quote = quote ? '' : char;
            token ??= '';
        } else if (!quote && /\s/.test(char)) {
            if (token !== undefined) tokens.push(token);
            token = undefined;
        } else {
            token = (token ?? '') + char;
        }
    }
    return token === undefined ? tokens : [...tokens, token];
}

/**
 * Reads as the Command Prompt does: outside of quotes, a `^` goes away, and the character after it
 * then has no meaning for the Command Prompt. What is left is what the program gets.
 */
function removeCarets(source: string): string {
    let result = '';
    let isQuoted = false;
    for (let index = 0; index < source.length; index += 1) {
        const isCaret = source[index] === '^' && !isQuoted && index + 1 < source.length;
        if (isCaret) index += 1;
        else if (source[index] === '"') isQuoted = !isQuoted;
        result += source[index];
    }
    return result;
}

/**
 * A quote which is part of the text: `\"`, or `""` inside of double quotes as Windows writes it. Two
 * backslashes before a quote are one backslash, and the quote then ends the text.
 */
function readEscapedQuote(source: string, index: number, quote: string): { text: string; length: number } | undefined {
    if (quote && source.startsWith('""', index) && source[index + 2] !== undefined) return { text: '"', length: 2 };

    const backslashes = /^\\*/.exec(source.slice(index))![0].length;
    const next = source[index + backslashes];
    if (backslashes === 0 || (next !== '"' && (quote || next !== "'"))) return undefined;
    const kept = '\\'.repeat(Math.floor(backslashes / 2));
    return backslashes % 2 === 1 ? { text: kept + next, length: backslashes + 1 } : { text: kept, length: backslashes };
}
