import { findOptionSpec, optionNames } from './catalog/optionSpecs';
import { inferOutputExtension, normalizeExtension } from './export/outputExtension';
import type { CustomExportProfile, ExportProfile, PandocExportProfile } from './export/types';
import type {
    OptionSpec,
    PandocOptionCatalog,
    ProfileDraft,
    ProfileOptionRow
} from './types';

export function createProfileDraft(profile: ExportProfile): ProfileDraft {
    if (profile.type === 'custom') {
        return createCustomDraft(profile);
    }

    return {
        id: profile.id,
        name: profile.name,
        type: 'pandoc',
        extension: profile.extension,
        optionRows: createPandocProfileRows(profile),
        customCommandTemplate: '',
        customShell: false,
        openOutputFile: profile.openOutputFile,
        revealOutputFile: profile.revealOutputFile
    };
}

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
        extension: inferOutputExtension(to, draft.extension),
        inputPath: optionalString(command.inputPath ?? '${currentPath}'),
        from: optionalString(command.from ?? ''),
        to,
        outputPath: optionalString(command.outputPath ?? defaultOutputPathTemplate()),
        standalone: command.standalone ?? false,
        resourcePaths: optionalList(command.resourcePaths),
        luaFilters: optionalList(command.luaFilters),
        metadata: Object.keys(command.metadata).length > 0 ? command.metadata : undefined,
        extraArgs: command.extraArgs,
        openOutputFile: draft.openOutputFile,
        revealOutputFile: draft.revealOutputFile
    };
}

export function addEmptyOptionRow(draft: ProfileDraft): void {
    draft.optionRows.push({ key: '', value: '' });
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

    for (const row of rows) {
        if (row.role === 'input') {
            result.inputPath = row.value.trim();
            continue;
        }
        if (!row.key.trim()) continue;
        const spec = findOptionSpec(catalog, row.key);
        if (!applyMappedRow(result, row, spec)) {
            result.extraArgs.push(...compileOptionRow(row, spec));
        }
    }

    return result;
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
        openOutputFile: profile.openOutputFile,
        revealOutputFile: profile.revealOutputFile
    };
}

function createPandocProfileRows(profile: PandocExportProfile): ProfileOptionRow[] {
    const extraRows = parseExtraArgs(profile.extraArgs ?? []);
    const outputRow = firstOutputRow(extraRows);

    return [
        { key: 'input file', value: profile.inputPath ?? '${currentPath}', role: 'input' },
        { key: '-f', value: profile.from ?? '${fromFormat}' },
        { key: '-t', value: profile.to },
        { key: '-o', value: profile.outputPath ?? outputRow?.value ?? defaultOutputPathTemplate() },
        ...(profile.standalone === false ? [] : [{ key: '-s', value: '' }]),
        ...(profile.resourcePaths ?? []).map(value => ({ key: '--resource-path', value })),
        ...(profile.luaFilters ?? []).map(value => ({ key: '-L', value })),
        ...Object.entries(profile.metadata ?? {}).map(([key, value]) => ({ key: '-M', value: `${key}=${value}` })),
        ...extraRows.filter(row => !isOutputKey(row.key))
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
        openOutputFile: draft.openOutputFile,
        revealOutputFile: draft.revealOutputFile
    };
}

function parseExtraArgs(args: string[]): ProfileOptionRow[] {
    const rows: ProfileOptionRow[] = [];

    for (let index = 0; index < args.length; index += 1) {
        const token = args[index];
        const split = splitEqualsOption(token);
        const next = args[index + 1];
        const hasSeparateValue = token.startsWith('-') && next && !next.startsWith('-');
        rows.push({
            key: split.key,
            value: split.value ?? (hasSeparateValue ? next : '')
        });
        if (hasSeparateValue && split.value === undefined) index += 1;
    }

    return rows;
}

function compileOptionRow(row: ProfileOptionRow, spec?: OptionSpec): string[] {
    const key = normalizeRowKey(row.key, spec);
    const value = row.value.trim();
    const hasArgumentAlternative = spec?.valueAlternatives?.some(alternative =>
        alternative.valueKind !== 'none') ?? false;

    if (spec?.valueKind === 'none' && !hasArgumentAlternative) return [key];
    if (!value) return [key];
    if (spec?.valueSeparators?.[key] === 'equals') return [`${key}=${value}`];
    return [key, value];
}

function normalizeRowKey(key: string, spec?: OptionSpec): string {
    const trimmed = key.trim();
    const requested = splitEqualsOption(trimmed).key;
    return !spec || optionNames(spec).includes(requested) ? requested : spec.key;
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

function splitEqualsOption(token: string): { key: string; value?: string } {
    const index = token.indexOf('=');
    if (index < 0 || !token.startsWith('-')) return { key: token };
    return {
        key: token.slice(0, index),
        value: token.slice(index + 1)
    };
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

function firstOutputRow(rows: ProfileOptionRow[]): ProfileOptionRow | undefined {
    return rows.find(row => isOutputKey(row.key));
}

function isOutputKey(key: string): boolean {
    return ['-o', '--output'].includes(key);
}

function defaultOutputPathTemplate(): string {
    return '${outputDir}/${currentFileName}${outputExtension}';
}
