import { parseValueSyntax } from './valueSyntax';
import type { OptionField, OptionSpec, PandocOptionCatalog } from '../types';

/** One name of an option with what follows it in the manual: `--from` and `=FORMAT`. */
export interface OptionName {
    name: string;
    valueSyntax?: string;
}

const OPTION_NAME = /^(-{1,2}[A-Za-z0-9][A-Za-z0-9-]*)(\s+\S+|[=[]\S*)?$/;

/** The options which a preset stores in a field of its own instead of in `extraArgs`. */
const FIELDS_BY_NAME: Record<string, OptionField> = {
    '--from': 'from',
    '--to': 'to',
    '--output': 'output',
    '--standalone': 'standalone',
    '--resource-path': 'resourcePath',
    '--lua-filter': 'luaFilter',
    '--metadata': 'metadata'
};

/** The options which do more if they are there several times. The manual says so in other words for each. */
const REPEATABLE_OPTIONS = [
    '--metadata',
    '--metadata-file',
    '--defaults',
    '--variable',
    '--variable-json',
    '--filter',
    '--lua-filter',
    '--resource-path',
    '--css',
    '--include-in-header',
    '--include-before-body',
    '--include-after-body',
    '--bibliography',
    '--pdf-engine-opt',
    '--request-header',
    '--syntax-definition',
    '--epub-embed-font',
    '--typst-input'
];

export function parseOptionName(text: string): OptionName | undefined {
    const match = text.match(OPTION_NAME);
    return match ? { name: match[1], valueSyntax: match[2]?.trim() } : undefined;
}

/**
 * Creates one spec for all names of an option which take the same values. `-M KEY[=VAL]` and
 * `--metadata=KEY[:VAL]` do not, so that they get two.
 */
export function createOptionSpecs(names: OptionName[], description = ''): OptionSpec[] {
    const groups = new Map<string, OptionName[]>();
    for (const name of names) {
        const { valuePlaceholder = '' } = parseValueSyntax(name.valueSyntax);
        groups.set(valuePlaceholder, [...(groups.get(valuePlaceholder) ?? []), name]);
    }
    const mapsTo = names.map(({ name }) => FIELDS_BY_NAME[name]).find(Boolean);

    return Array.from(groups.values(), group => ({
        key: group[0].name,
        aliases: group.slice(1).map(({ name }) => name),
        name: (group.find(({ name }) => name.startsWith('--')) ?? group[0]).name.replace(/^--?/, ''),
        description,
        // OFILE is our word for a file which Pandoc writes. It has a control of its own.
        ...parseValueSyntax(mapsTo === 'output' ? 'OFILE' : group[0].valueSyntax),
        valueSeparators: valueSeparators(group),
        repeatable: names.some(({ name }) => REPEATABLE_OPTIONS.includes(name)),
        mapsTo
    }));
}

/** Adds the options of `others` whose names `options` does not have. */
export function addMissingOptions(options: OptionSpec[], others: OptionSpec[]): OptionSpec[] {
    const known = new Set(options.flatMap(optionNames));
    return [
        ...options,
        ...others.filter(option => !optionNames(option).some(name => known.has(name)))
    ].sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether every Pandoc preset has a fixed row for the option: `-f`, `-t` and `-o`. */
export function isCoreOption(spec: OptionSpec): boolean {
    return spec.mapsTo === 'from' || spec.mapsTo === 'to' || spec.mapsTo === 'output';
}

export function findOptionSpec(catalog: PandocOptionCatalog, key: string): OptionSpec | undefined {
    const name = key.trim().replace(/[= [].*$/, '');
    return catalog.options.find(spec => optionNames(spec).includes(name));
}

export function optionNames(spec: OptionSpec): string[] {
    return [spec.key, ...spec.aliases];
}

/** Whether Pandoc takes the next argument for the value. One which can be left out must follow after `=`. */
export function needsValue({ valueKind, valueAlternatives }: OptionSpec): boolean {
    return valueKind !== 'none' && !valueAlternatives?.some(({ id }) => id === 'none');
}

function valueSeparators(names: OptionName[]): OptionSpec['valueSeparators'] {
    return Object.fromEntries(names
        .filter(({ valueSyntax }) => valueSyntax)
        .map(({ name, valueSyntax }) => [name, /^\[?=/.test(valueSyntax!) ? 'equals' : 'space']));
}
