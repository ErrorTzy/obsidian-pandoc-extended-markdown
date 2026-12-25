import type {
    CustomExportProfile,
    ExportProfile
} from './export/types';
import { inferOutputExtension } from './export/outputExtension';
import { findOptionSpec } from './catalog';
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
        from: '',
        to: '',
        standalone: false,
        resourcePaths: [],
        luaFilters: [],
        metadata: {},
        optionRows: createPandocProfileRows(profile),
        customCommandTemplate: '',
        customShell: false,
        openOutputFile: profile.openOutputFile,
        revealOutputFile: profile.revealOutputFile
    };
}

export function createProfileDrafts(profiles: ExportProfile[]): ProfileDraft[] {
    return profiles.map(createProfileDraft);
}

export function compileProfileDraft(
    draft: ProfileDraft,
    catalog?: PandocOptionCatalog
): ExportProfile {
    if (draft.type === 'custom') {
        return compileCustomDraft(draft);
    }

    const command = readDraftCommandRows(draft.optionRows, catalog);
    const to = (command.to ?? draft.to).trim();

    return {
        id: draft.id.trim(),
        name: draft.name.trim(),
        type: 'pandoc',
        extension: inferOutputExtension(to, draft.extension),
        inputPath: optionalString(command.inputPath ?? '${currentPath}'),
        from: optionalString(command.from ?? draft.from),
        to,
        outputPath: optionalString(command.outputPath ?? defaultOutputPathTemplate()),
        standalone: command.standalone ?? draft.standalone,
        resourcePaths: cleanList([...draft.resourcePaths, ...command.resourcePaths]),
        luaFilters: cleanList([...draft.luaFilters, ...command.luaFilters]),
        metadata: cleanRecord({ ...draft.metadata, ...command.metadata }),
        extraArgs: command.extraArgs,
        openOutputFile: draft.openOutputFile,
        revealOutputFile: draft.revealOutputFile
    };
}

export function compileProfileDrafts(
    drafts: ProfileDraft[],
    catalog?: PandocOptionCatalog
): ExportProfile[] {
    return drafts.map(draft => compileProfileDraft(draft, catalog));
}

export function createEmptyOptionRow(index: number): ProfileOptionRow {
    return {
        id: `option-${Date.now()}-${index}`,
        key: '',
        value: '',
        enabled: true
    };
}

export function createDefaultPandocRows(): ProfileOptionRow[] {
    return [
        createInputRow(),
        createOptionRow('field-from', '-f', 'markdown'),
        createOptionRow('field-to', '-t', 'html'),
        createOptionRow('field-output', '-o', defaultOutputPathTemplate()),
        createOptionRow('field-standalone', '-s', '')
    ];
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
    catalog?: PandocOptionCatalog
): DraftCommandRows {
    const result: DraftCommandRows = {
        resourcePaths: [],
        luaFilters: [],
        metadata: {},
        extraArgs: []
    };

    for (const row of rows) {
        if (!row.enabled) continue;
        if (row.role === 'input') {
            result.inputPath = row.value.trim();
            continue;
        }
        if (!row.key.trim()) continue;
        const spec = catalog ? findOptionSpec(catalog, row.key) : undefined;
        if (!applyMappedRow(result, row, spec)) {
            result.extraArgs.push(...compileOptionRow(row, catalog));
        }
    }

    return result;
}

export function parseKeyValueLines(text: string): Record<string, string> {
    const result: Record<string, string> = {};

    for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const index = trimmed.indexOf('=');
        if (index < 1) continue;
        result[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim();
    }

    return result;
}

export function renderKeyValueLines(record: Record<string, string>): string {
    return Object.entries(record)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
}

function createCustomDraft(profile: CustomExportProfile): ProfileDraft {
    return {
        id: profile.id,
        name: profile.name,
        type: 'custom',
        extension: profile.extension,
        from: '',
        to: '',
        standalone: false,
        resourcePaths: [],
        luaFilters: [],
        metadata: {},
        optionRows: [],
        customCommandTemplate: profile.commandTemplate,
        customShell: profile.shell === true,
        openOutputFile: profile.openOutputFile,
        revealOutputFile: profile.revealOutputFile
    };
}

function createPandocProfileRows(profile: Extract<ExportProfile, { type: 'pandoc' }>): ProfileOptionRow[] {
    const extraRows = parseExtraArgs(profile.extraArgs ?? []);
    const outputRow = firstOutputRow(extraRows);

    return [
        createInputRow(profile.inputPath),
        createOptionRow('field-from', '-f', profile.from ?? '${fromFormat}'),
        createOptionRow('field-to', '-t', profile.to),
        createOptionRow('field-output', '-o', profile.outputPath ?? outputRow?.value ?? defaultOutputPathTemplate()),
        ...(profile.standalone === false ? [] : [createOptionRow('field-standalone', '-s', '')]),
        ...(profile.resourcePaths ?? []).map((value, index) =>
            createOptionRow(`resource-path-${index}`, '--resource-path', value)),
        ...(profile.luaFilters ?? []).map((value, index) =>
            createOptionRow(`lua-filter-${index}`, '-L', value)),
        ...Object.entries(profile.metadata ?? {}).map(([key, value], index) =>
            createOptionRow(`metadata-${index}`, '-M', `${key}=${value}`)),
        ...extraRows.filter(row => !isOutputKey(row.key))
    ];
}

function createInputRow(value = '${currentPath}'): ProfileOptionRow {
    return {
        id: 'field-input',
        key: 'input file',
        value,
        enabled: true,
        role: 'input'
    };
}

function createOptionRow(id: string, key: string, value: string): ProfileOptionRow {
    return {
        id,
        key,
        value,
        enabled: true
    };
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
            id: `option-${index}`,
            key: split.key,
            value: split.value ?? (hasSeparateValue ? next : ''),
            enabled: true
        });
        if (hasSeparateValue && split.value === undefined) index += 1;
    }

    return rows;
}

function compileOptionRow(
    row: ProfileOptionRow,
    catalog?: PandocOptionCatalog
): string[] {
    const spec = catalog ? findOptionSpec(catalog, row.key) : undefined;
    const key = normalizeRowKey(row.key, spec);
    const value = row.value.trim();
    const hasArgumentAlternative = spec?.valueAlternatives?.some(alternative =>
        alternative.valueKind !== 'none') ?? false;

    if (spec?.valueKind === 'none' && !hasArgumentAlternative) return [key];
    if (!value) return [key];
    if (valueSeparatorForKey(spec, key) === 'equals') return [`${key}=${value}`];
    return [key, value];
}

function normalizeRowKey(key: string, spec?: OptionSpec): string {
    const trimmed = key.trim();
    const requested = splitEqualsOption(trimmed).key;
    if (spec) {
        const tokens = [spec.key, ...spec.aliases];
        return tokens.includes(requested) ? requested : spec.key;
    }
    return splitEqualsOption(trimmed).key;
}

function valueSeparatorForKey(
    spec: OptionSpec | undefined,
    key: string
): 'space' | 'equals' | undefined {
    return spec?.valueSeparators?.[key] ?? spec?.valueSeparator;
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

function cleanList(values: string[]): string[] | undefined {
    const cleaned = values.map(value => value.trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : undefined;
}

function cleanRecord(record: Record<string, string>): Record<string, string> | undefined {
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(record)) {
        if (key.trim() && value.trim()) cleaned[key.trim()] = value.trim();
    }
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function optionalString(value: string): string | undefined {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeExtension(extension: string): string {
    const trimmed = extension.trim();
    if (!trimmed) return '';
    return trimmed.startsWith('.') ? trimmed : `.${trimmed}`;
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
