import type { ProfileOptionRow } from '../types';

/** One option of a command, with the arguments which it consists of. */
export interface ArgRow extends ProfileOptionRow {
    args: string[];
}

/** Reads `--key=value`, `--key value`, and `--key`. */
export function readArgRows(args: string[]): ArgRow[] {
    const rows: ArgRow[] = [];
    for (let index = 0; index < args.length; index += 1) {
        const token = args[index];
        const split = splitEqualsOption(token);
        const next = args[index + 1];
        const hasSeparateValue = split.value === undefined && token.startsWith('-') && !!next && !next.startsWith('-');
        rows.push({
            key: split.key,
            value: split.value ?? (hasSeparateValue ? next : ''),
            args: hasSeparateValue ? [token, next] : [token]
        });
        if (hasSeparateValue) index += 1;
    }
    return rows;
}

export function splitEqualsOption(token: string): { key: string; value?: string } {
    const index = token.indexOf('=');
    if (index < 0 || !token.startsWith('-')) return { key: token };
    return {
        key: token.slice(0, index),
        value: token.slice(index + 1)
    };
}

/** Tells an option which the plugin adds from others, also in a saved preset. */
export function argRowId({ key, value }: ProfileOptionRow): string {
    return `${key} ${value}`.trim();
}

/** What is left of the options which the plugin adds after the user has removed some. */
export function withoutRemovedArgs(args: string[], removed: string[] | undefined): string[] {
    if (!removed || removed.length === 0) return args;
    return readArgRows(args).filter(row => !removed.includes(argRowId(row))).flatMap(row => row.args);
}
