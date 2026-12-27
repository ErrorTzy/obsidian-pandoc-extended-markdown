import { readPandocArgs, splitEqualsOption } from './args/argRows';
import { DEFAULT_OUTPUT_TEMPLATE, splitProfileOutput } from './args/outputOption';
import { findOptionSpec, needsValue, optionNames } from './catalog/optionSpecs';
import { inferOutputExtension, normalizeExtension } from './export/outputExtension';
import type { CustomExportProfile, ExportProfile, PandocExportProfile } from './export/types';
import type {
    OptionSpec,
    PandocOptionCatalog,
    ProfileDraft,
    ProfileOptionRow
} from './types';

/** The filters which run in the order of the command, together with the Lua filters. */
const OTHER_FILTERS = ['--filter', '--citeproc'];

/** The catalog says which arguments of the profile are the value of an option. */
export function createProfileDraft(profile: ExportProfile, catalog: PandocOptionCatalog): ProfileDraft {
    if (profile.type === 'custom') {
        return createCustomDraft(profile);
    }

    return {
        id: profile.id,
        name: profile.name,
        type: 'pandoc',
        extension: profile.extension,
        optionRows: createPandocProfileRows(profile, catalog),
        customCommandTemplate: '',
        customShell: false,
        keepsCitations: profile.keepsCitations,
        afterExport: profile.afterExport,
        withoutPluginSyntax: profile.withoutPluginSyntax,
        withoutArgs: profile.withoutArgs
    };
}

/** An input or output file whose field was cleared stays empty, unlike one without a row. */
export function compileProfileDraft(
    draft: ProfileDraft,
    catalog: PandocOptionCatalog
): ExportProfile {
    if (draft.type === 'custom') {
        return compileCustomDraft(draft);
    }

    const command = readDraftCommandRows(draft.optionRows, catalog);
    const to = command.to ?? '';

    return {
        id: draft.id.trim(),
        name: draft.name.trim(),
        type: 'pandoc',
        extension: draftExtension(to, command.outputPath, draft.extension),
        inputPath: command.inputPath ?? '${currentPath}',
        from: optionalString(command.from ?? ''),
        to,
        outputPath: command.outputPath ?? DEFAULT_OUTPUT_TEMPLATE,
        standalone: command.standalone ?? false,
        resourcePaths: optionalList(command.resourcePaths),
        luaFilters: optionalList(command.luaFilters),
        metadata: Object.keys(command.metadata).length > 0 ? command.metadata : undefined,
        extraArgs: command.extraArgs,
        keepsCitations: draft.keepsCitations,
        afterExport: draft.afterExport,
        withoutPluginSyntax: draft.withoutPluginSyntax,
        withoutArgs: draft.withoutArgs?.length ? draft.withoutArgs : undefined
    };
}

export interface DraftCommandRows {
    inputPath?: string;
    from?: string;
    to?: string;
    outputPath?: string;
    standalone?: boolean;
    resourcePaths: string[];
    luaFilters: string[];
    metadata: Record<string, string>;
    extraArgs: string[];
}

export function readDraftCommandRows(
    rows: ProfileOptionRow[],
    catalog: PandocOptionCatalog
): DraftCommandRows {
    const result: DraftCommandRows = {
        resourcePaths: [],
        luaFilters: [],
        metadata: {},
        extraArgs: []
    };

    let isAfterFilter = false;
    for (const row of rows) {
        if (row.role === 'input') {
            result.inputPath = row.value.trim();
            continue;
        }
        if (!row.key.trim()) continue;
        const spec = findOptionSpec(catalog, row.key);
        // The Lua filters of a profile run before its other arguments, so that a later one stays among those.
        const staysInPlace = isAfterFilter && spec?.mapsTo === 'luaFilter' && row.value.trim() !== '';
        if (staysInPlace || !applyMappedRow(result, row, spec)) {
            result.extraArgs.push(...compileOptionRow(row, spec));
        }
        isAfterFilter ||= spec !== undefined && optionNames(spec).some(name => OTHER_FILTERS.includes(name));
    }

    return result;
}

/** Slides of LaTeX Beamer become a PDF by the name of the file, unlike other files of the format. */
function draftExtension(to: string, outputPath: string | undefined, extension: string): string {
    return /\.pdf$/i.test(outputPath?.trim() ?? '') ? '.pdf' : inferOutputExtension(to, extension);
}

function createCustomDraft(profile: CustomExportProfile): ProfileDraft {
    return {
        id: profile.id,
        name: profile.name,
        type: 'custom',
        extension: profile.extension,
        optionRows: [],
        customCommandTemplate: profile.commandTemplate,
        customShell: profile.shell === true,
        afterExport: profile.afterExport
    };
}

function createPandocProfileRows(profile: PandocExportProfile, catalog: PandocOptionCatalog): ProfileOptionRow[] {
    const { outputPath, extraArgs } = splitProfileOutput(profile);

    return [
        { key: 'input file', value: profile.inputPath ?? '${currentPath}', role: 'input' },
        { key: '-f', value: profile.from ?? '${fromFormat}' },
        { key: '-t', value: profile.to },
        { key: '-o', value: outputPath ?? DEFAULT_OUTPUT_TEMPLATE },
        ...(profile.standalone ? [{ key: '-s', value: '' }] : []),
        ...(profile.resourcePaths ?? []).map(value => ({ key: '--resource-path', value })),
        ...(profile.luaFilters ?? []).map(value => ({ key: '-L', value })),
        ...Object.entries(profile.metadata ?? {}).map(([key, value]) => ({ key: '-M', value: `${key}=${value}` })),
        ...readPandocArgs(extraArgs, catalog).map(({ key, value = '' }) => ({ key, value }))
    ];
}

function compileCustomDraft(draft: ProfileDraft): CustomExportProfile {
    return {
        id: draft.id.trim(),
        name: draft.name.trim(),
        type: 'custom',
        extension: normalizeExtension(draft.extension),
        commandTemplate: draft.customCommandTemplate,
        shell: draft.customShell ? true : undefined,
        afterExport: draft.afterExport
    };
}

/** The arguments of a row. `readPandocArgs()` reads them as the same row again. */
function compileOptionRow(row: ProfileOptionRow, spec?: OptionSpec): string[] {
    const value = row.value.trim();
    if (!spec) return compileUnknownRow(row.key.trim(), value);

    const key = normalizeRowKey(row.key, spec);
    const isLong = key.startsWith('--');
    if (needsValue(spec)) {
        // An empty value stays one, as the option would else take the next argument for its value.
        if (!value) return isLong ? [`${key}=`] : [key, ''];
        return spec.valueSeparators?.[key] === 'equals' ? [`${key}=${value}`] : [key, value];
    }

    const takesValue = spec.valueAlternatives?.some(alternative => alternative.valueKind !== 'none') ?? false;
    if (!value || !takesValue) return [key];
    // Pandoc only reads a value which can be left out in the argument of the option.
    return [isLong ? `${key}=${value}` : `${key}${value}`];
}

/** An option which Pandoc does not know is written as it is. Nothing says what it takes. */
function compileUnknownRow(key: string, value: string): string[] {
    if (!value) return [key];
    const name = splitEqualsOption(key).key;
    // Pandoc takes this for all long options, while the next argument could be an input file.
    return name.startsWith('--') ? [`${name}=${value}`] : [name, value];
}

function normalizeRowKey(key: string, spec: OptionSpec): string {
    const requested = splitEqualsOption(key.trim()).key;
    return optionNames(spec).includes(requested) ? requested : spec.key;
}

function applyMappedRow(
    result: DraftCommandRows,
    row: ProfileOptionRow,
    spec?: OptionSpec
): boolean {
    if (!spec) return false;
    const value = row.value.trim();

    if (spec.mapsTo === 'from') {
        result.from = value;
        return true;
    }
    if (spec.mapsTo === 'to') {
        result.to = value;
        return true;
    }
    if (spec.mapsTo === 'output') {
        result.outputPath = value;
        return true;
    }
    if (spec.mapsTo === 'standalone') {
        result.standalone = value !== 'false';
        return true;
    }
    if (spec.mapsTo === 'resourcePath') {
        if (value) result.resourcePaths.push(value);
        return true;
    }
    if (spec.mapsTo === 'luaFilter') {
        if (value) result.luaFilters.push(value);
        return true;
    }
    if (spec.mapsTo === 'metadata') {
        return !value || addMetadata(result.metadata, value);
    }

    return false;
}

/**
 * Pandoc reads `-M draft` as true and makes a list of repeated keys. The record cannot hold these,
 * so that they stay extra arguments.
 */
function addMetadata(metadata: Record<string, string>, text: string): boolean {
    const index = keyValueSeparatorIndex(text);
    const key = text.slice(0, Math.max(index, 0)).trim();
    const value = text.slice(index + 1).trim();
    if (!key || !value || key in metadata) return false;

    metadata[key] = value;
    return true;
}

function keyValueSeparatorIndex(text: string): number {
    const equalsIndex = text.indexOf('=');
    const colonIndex = text.indexOf(':');
    if (equalsIndex < 0) return colonIndex;
    if (colonIndex < 0) return equalsIndex;
    return Math.min(equalsIndex, colonIndex);
}

function optionalList(values: string[]): string[] | undefined {
    return values.length > 0 ? values : undefined;
}

function optionalString(value: string): string | undefined {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}
