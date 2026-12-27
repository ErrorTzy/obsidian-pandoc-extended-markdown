import { namesOutputFile } from './args/outputOption';
import { parsePandocFormatValue } from './catalog/formatExtensions';
import { findOptionSpec } from './catalog/optionSpecs';
import { looksLikePathValue, looksLikeUrlValue } from './catalog/valueWidgets';
import { readDraftCommandRows } from './profileDraft';
import { getExportTemplateVariableNames } from './templates/template';
import type {
    OptionField,
    OptionSpec,
    OptionValueAlternative,
    OptionValueKind,
    PandocOptionCatalog,
    ProfileDraft,
    ProfileOptionRow,
    ValidationIssue
} from './types';

/** The labels are the names of the rows in the dialogs. */
const CORE_FIELDS: Partial<Record<OptionField, { missing: string; label: string }>> = {
    from: { missing: 'Choose a format in “Read the note as”.', label: '“Read the note as”' },
    to: { missing: 'Choose an output format.', label: '“Write as”' },
    output: { missing: 'Choose where to save the file.', label: '“Save to”' }
};
const MISSING_INPUT = 'Choose the file to export.';
/** A reader or writer which the user has written in Lua. Pandoc has no list of them. */
const LUA_FORMAT = /\.lua$/i;
const COMMAND_NOT_ALLOWED = 'The command does not run until “Allow this command to run” is on.';

/** The errors as a message which starts with `introduction`, or nothing if there are none. */
export function describeErrors(introduction: string, issues: ValidationIssue[]): string | undefined {
    const messages = issues
        .filter(({ severity }) => severity === 'error')
        .map(({ message }) => message);

    return messages.length > 0 ? [introduction, ...messages.map(message => `• ${message}`)].join('\n') : undefined;
}

/** Finds the problems of one preset, except for those of its name. */
export function validateProfileDraft(
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    knownVariables: string[]
): ValidationIssue[] {
    const issues = draft.extension.trim() ? [] : [error('Enter the extension of the output file, such as .pdf.')];
    if (draft.type === 'custom') {
        if (!draft.customCommandTemplate.trim()) return [...issues, error('Enter the command to run.')];
        // The preset can be saved like this, but an export would only fail.
        return draft.customShell ? issues : [...issues, warning(COMMAND_NOT_ALLOWED)];
    }

    const { from = '', to = '' } = readDraftCommandRows(draft.optionRows, catalog);
    return [
        ...issues,
        ...(from ? validateFormat('from', from, catalog.inputFormats, knownVariables) : []),
        ...(to ? validateFormat('to', to, catalog.outputFormats, knownVariables) : [error(CORE_FIELDS.to!.missing)]),
        ...validateRequiredRows(draft.optionRows, catalog),
        ...validateRows(draft.optionRows, catalog, knownVariables)
    ];
}

export function validateProfileDraftNames(drafts: ProfileDraft[]): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    const seen = new Set<string>();

    for (const draft of drafts) {
        const name = draft.name.trim();
        const normalized = name.toLowerCase();
        if (!name) {
            issues.push(error('Give the preset a name.'));
        } else if (seen.has(normalized)) {
            issues.push(error(`Another preset is already called “${name}”. Choose another name.`));
        }
        seen.add(normalized);
    }

    return issues;
}

function validateFormat(
    field: 'from' | 'to',
    value: string,
    formats: string[],
    knownVariables: string[]
): ValidationIssue[] {
    if (getExportTemplateVariableNames(value).length > 0) {
        return validateVariables(CORE_FIELDS[field]!.label, value, knownVariables);
    }
    const { baseFormat } = parsePandocFormatValue(value);
    if (formats.length === 0 || formats.includes(baseFormat) || LUA_FORMAT.test(baseFormat)) return [];

    return [warning(`Your Pandoc does not know the format “${baseFormat}” in ${CORE_FIELDS[field]!.label}.`)];
}

function validateRequiredRows(rows: ProfileOptionRow[], catalog: PandocOptionCatalog): ValidationIssue[] {
    const fields = rows
        .filter(row => row.role !== 'input')
        .map(row => findOptionSpec(catalog, row.key)?.mapsTo);
    const missing = Object.entries(CORE_FIELDS)
        // An output format which has no row is also empty, which is reported already.
        .filter(([field]) => field !== 'to' && !fields.includes(field as OptionField))
        .map(([, core]) => error(core.missing));

    return rows.some(row => row.role === 'input') ? missing : [error(MISSING_INPUT), ...missing];
}

function validateRows(
    rows: ProfileOptionRow[],
    catalog: PandocOptionCatalog,
    knownVariables: string[]
): ValidationIssue[] {
    const seen = new Set<OptionSpec>();

    return rows.flatMap(row => {
        if (row.role === 'input') return validateInputRow(row.value.trim(), knownVariables);
        if (!row.key.trim()) return [];
        const spec = findOptionSpec(catalog, row.key);
        if (!spec) return [warning(unknownOptionMessage(row.key))];

        const issues = validateValue(row, spec, knownVariables);
        if (seen.has(spec)) issues.push(...validateRepetition(row.key.trim(), spec));
        seen.add(spec);
        return issues;
    });
}

/** The dialogs show this at the option itself, and so leave it out of the list of all problems. */
export function unknownOptionMessage(key: string): string {
    return `Unknown Pandoc option “${key}”.`;
}

/** Finds the problems of one option, without those of the whole command. */
export function validateOptionRow(
    row: ProfileOptionRow,
    catalog: PandocOptionCatalog,
    knownVariables: string[]
): ValidationIssue[] {
    const spec = findOptionSpec(catalog, row.key);
    return spec ? validateValue(row, spec, knownVariables) : [];
}

function validateInputRow(value: string, knownVariables: string[]): ValidationIssue[] {
    return value ?
        validateVariables('The file to export', value, knownVariables) :
        [error(MISSING_INPUT)];
}

/** The messages name the option as the row does, which can be another name than the first one of the manual. */
function validateValue(row: ProfileOptionRow, spec: OptionSpec, knownVariables: string[]): ValidationIssue[] {
    const key = row.key.trim();
    const value = row.value.trim();
    if (spec.mapsTo === 'output' && !namesOutputFile(value)) return [error(CORE_FIELDS.output!.missing)];
    if (!value) {
        // An empty format is a problem of the whole command.
        const isOptional = spec.valueKind === 'none' || spec.mapsTo === 'from' || spec.mapsTo === 'to';
        if (isOptional) return [];
        return [error(`Enter a value for ${key}, or remove this option.`)];
    }

    const issues: ValidationIssue[] = [];
    if (takesOnlyNumbers(spec) && !/^-?\d+$/.test(value)) {
        issues.push(error(`Enter a whole number for ${key}.`));
    }
    const { valueKind, values } = selectedAlternative(value, spec) ?? spec;
    if (valueKind === 'enum' && values?.length && !values.includes(value)) {
        issues.push(warning(`“${value}” is not a known value for ${key}.`));
    }
    if (isPathKind(valueKind)) {
        issues.push(...validateVariables(key, value, knownVariables));
    }
    return issues;
}

function validateRepetition(key: string, spec: OptionSpec): ValidationIssue[] {
    const coreField = spec.mapsTo && CORE_FIELDS[spec.mapsTo];
    if (coreField) {
        return [warning(`${coreField.label} is there more than once. Pandoc uses the last one.`)];
    }
    return spec.repeatable ? [] : [warning(`${key} is usually used only once.`)];
}

function validateVariables(label: string, value: string, knownVariables: string[]): ValidationIssue[] {
    const unknown = getExportTemplateVariableNames(value).filter(name => !knownVariables.includes(name));

    return unknown.length > 0 ?
        [warning(`${label} has variables which do not exist: ${unknown.join(', ')}.`)] :
        [];
}

function takesOnlyNumbers(spec: OptionSpec): boolean {
    // --number-offset also takes a list like 1,4.
    const kinds = spec.valueAlternatives?.map(alternative => alternative.valueKind) ?? [];
    return [spec.valueKind, ...kinds].every(kind => kind === 'integer');
}

/** What kind of value the user probably means, for an option which takes several. */
function selectedAlternative(
    value: string,
    spec: OptionSpec
): OptionValueAlternative | undefined {
    const alternatives = spec.valueAlternatives;
    if (!alternatives || alternatives.length <= 1) return undefined;
    const valueAlternative = alternatives.find(alternative => alternative.values?.includes(value));
    if (valueAlternative) return valueAlternative;
    if (looksLikeUrlValue(value)) {
        const url = alternatives.find(alternative => alternative.id === 'URL');
        if (url) return url;
    }
    if (looksLikePathValue(value)) {
        const path = alternatives.find(({ valueKind }) => isPathKind(valueKind));
        if (path) return path;
    }
    return alternatives.find(({ valueKind }) => valueKind !== 'none' && !isPathKind(valueKind)) ??
        alternatives.find(({ valueKind }) => isPathKind(valueKind));
}

function isPathKind(kind: OptionValueKind): boolean {
    return ['file', 'directory', 'path', 'pathList'].includes(kind);
}

function error(message: string): ValidationIssue {
    return { severity: 'error', message };
}

function warning(message: string): ValidationIssue {
    return { severity: 'warning', message };
}
