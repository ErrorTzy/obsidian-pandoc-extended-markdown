import { findOptionSpec, isCoreOption } from '../catalog/optionSpecs';
import { findEntry, rowsOfEntry } from './optionEntries';
import { longOptionName, removeRows } from './optionRows';
import type { OptionSpec, PandocOptionCatalog, ProfileDraft, ProfileOptionRow } from '../types';
import type { OptionEntry } from './optionEntries';

/** What a typed or pasted command line sets. */
export interface PastedArguments {
    rows: ProfileOptionRow[];
    /** The options which this version of Pandoc does not know. They are also in `rows`. */
    unknown: ProfileOptionRow[];
    /** What is not taken over: the files and formats, which have controls of their own. */
    skipped: string[];
}

/** Reads arguments as a shell does. Files and formats are left out. */
export function parsePastedArguments(text: string, catalog: PandocOptionCatalog): PastedArguments {
    const result: PastedArguments = { rows: [], unknown: [], skipped: [] };
    const tokens = splitCommandLine(text);
    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index];
        if (!/^-./.test(token)) {
            const isProgram = index === 0 && /(?:^|[\\/])pandoc(?:\.exe)?$/i.test(token);
            if (!isProgram) result.skipped.push(token);
            continue;
        }
        const { key, value: attached } = splitToken(token, catalog);
        const spec = findOptionSpec(catalog, key);
        const next = tokens[index + 1];
        const takesNext = attached === undefined && next !== undefined && (spec ? needsValue(spec) : !next.startsWith('-'));
        if (takesNext) index += 1;
        const value = attached ?? (takesNext ? next : '');
        const row = { key: longOptionName(catalog, key), value };
        if (spec && isCoreOption(spec)) {
            result.skipped.push(row.key);
            continue;
        }
        result.rows.push(row);
        if (!spec) result.unknown.push(row);
    }
    return result;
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

/** Splits `-V key=value` and `--name=value`, and `-Vkey=value` for options which take a value. */
function splitToken(token: string, catalog: PandocOptionCatalog): { key: string; value?: string } {
    if (!token.startsWith('--') && token.length > 2) {
        const spec = findOptionSpec(catalog, token.slice(0, 2));
        if (spec && spec.valueKind !== 'none') return { key: token.slice(0, 2), value: token.slice(2) };
    }
    const index = token.indexOf('=');
    return index < 0 ? { key: token } : { key: token.slice(0, index), value: token.slice(index + 1) };
}

/** Values which can be left out must follow after `=`. */
function needsValue({ valueKind, valueAlternatives }: OptionSpec): boolean {
    return valueKind !== 'none' && !valueAlternatives?.some(({ id }) => id === 'none');
}

/** Knows quotes, and the backslash at the end of a line. A backslash in a path of Windows stays. */
function splitCommandLine(text: string): string[] {
    const parts = text.replace(/[\\^`]\r?\n/g, ' ').match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? [];
    return parts.map(part => part.replace(/"([^"]*)"|'([^']*)'/g, (_, double?: string, single?: string) =>
        double ?? single ?? ''));
}
