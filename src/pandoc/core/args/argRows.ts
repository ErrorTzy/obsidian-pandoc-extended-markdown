import { findOptionSpec, needsValue, optionNames } from '../catalog/optionSpecs';
import type { OptionSpec, PandocOptionCatalog, ProfileOptionRow } from '../types';

/** One option of a command, with the arguments which it consists of. */
export interface ArgRow extends ProfileOptionRow {
    args: string[];
}

/** One argument as Pandoc takes it: an option, with its value if it has one, or a file. */
export interface PandocArg {
    /** The option as it is written, or the file. */
    key: string;
    /** Nothing if there is none, unlike the empty value of `--css=`. */
    value?: string;
    /** Nothing for a file, and for an option which this Pandoc does not know. */
    spec?: OptionSpec;
    isFile: boolean;
}

/** Pandoc takes all arguments after it for files. */
export const END_OF_OPTIONS = '--';

/**
 * Reads arguments as Pandoc does. Only the catalog says whether the argument after an option is its
 * value: `--css a.css` is one option, while `--citeproc a.yaml` is an option and a file. An option
 * which the catalog lacks never takes the next argument, so that what is not understood stays as it is.
 */
export function readPandocArgs(args: string[], catalog: PandocOptionCatalog): PandocArg[] {
    const result: PandocArg[] = [];
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === END_OF_OPTIONS) return [...result, ...args.slice(index).map(toFile)];
        if (!/^-./.test(arg)) {
            result.push(toFile(arg));
            continue;
        }
        const options = splitOptions(arg, catalog);
        const last = options[options.length - 1];
        if (last.value === undefined && last.spec && needsValue(last.spec) && index + 1 < args.length) {
            index += 1;
            last.value = args[index];
        }
        result.push(...options);
    }
    return result;
}

/**
 * Reads the arguments which the plugin itself adds to a command: `--key=value`, `--key value`, and
 * `--key`. It writes them so that the next argument is the value, unless it starts with `-`.
 */
export function readPlannedArgRows(args: string[]): ArgRow[] {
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
    return readPlannedArgRows(args).filter(row => !removed.includes(argRowId(row))).flatMap(row => row.args);
}

function toFile(key: string): PandocArg {
    return { key, isFile: true };
}

/** The options in one argument: `--toc=false` is one with a value, and `-sN` are two. */
function splitOptions(arg: string, catalog: PandocOptionCatalog): PandocArg[] {
    if (!arg.startsWith('--')) return splitLetters(arg, catalog) ?? [{ key: arg, isFile: false }];

    const { key, value } = splitEqualsOption(arg);
    const spec = findOptionSpec(catalog, key);
    // Nothing says whether an unknown option needs its empty value, so that it stays in the name.
    return [spec || value ? { key, value, spec, isFile: false } : { key: arg, isFile: false }];
}

/**
 * The options in an argument like `-sN` or `-Vlang=de`: the first letter which needs a value gets the
 * rest. Nothing if a letter is no option, as the argument then means something else.
 */
function splitLetters(arg: string, catalog: PandocOptionCatalog): PandocArg[] | undefined {
    const options: PandocArg[] = [];
    for (let index = 1; index < arg.length; index += 1) {
        const key = `-${arg[index]}`;
        const spec = findOptionSpec(catalog, key);
        if (!spec) return undefined;

        const rest = arg.slice(index + 1);
        // Pandoc reads `-Nfalse` as a switch which is off, but only if nothing else is in the argument.
        const switched = index === 1 && rest !== '' ? findSwitch(catalog, key, spec, rest) : undefined;
        if (switched) return [{ ...switched, value: rest, isFile: false }];

        const takesRest = rest !== '' && needsValue(spec);
        options.push({ key, value: takesRest ? rest : undefined, spec, isFile: false });
        if (needsValue(spec)) break;
    }
    return options;
}

/**
 * The option with a name which takes `value`, if it is one of its choices. The manual lists `-N` apart
 * from `--number-sections[=true|false]`, with the same text, and only the long name says what both take.
 */
function findSwitch(
    catalog: PandocOptionCatalog,
    key: string,
    spec: OptionSpec,
    value: string
): Pick<PandocArg, 'key' | 'spec'> | undefined {
    const takesValue = (item: OptionSpec) => item.valueAlternatives?.some(({ values }) => values?.includes(value));
    if (takesValue(spec)) return { key, spec };

    const other = catalog.options.find(item => item.description !== '' && item.description === spec.description && takesValue(item));
    const name = other && optionNames(other).find(item => item.startsWith('--'));
    return name ? { key: name, spec: other } : undefined;
}
