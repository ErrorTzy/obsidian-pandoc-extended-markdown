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

const CORE_FIELDS: Partial<Record<OptionField, { row: string; label: string }>> = {
    from: { row: '-f input format', label: 'Input format (-f/--from)' },
    to: { row: '-t output format', label: 'Output format (-t/--to)' },
    output: { row: '-o output file', label: 'Output file (-o/--output)' }
};

/** Finds the problems of one preset, except for those of its name. */
export function validateProfileDraft(
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    knownVariables: string[]
): ValidationIssue[] {
    const issues = draft.extension.trim() ? [] : [error('Output extension is required.')];
    if (draft.type === 'custom') {
        return draft.customCommandTemplate.trim() ?
            issues :
            [...issues, error('Custom command template is required.')];
    }

    const { from = '', to = '' } = readDraftCommandRows(draft.optionRows, catalog);
    return [
        ...issues,
        ...(from ? validateFormat('from', from, catalog.inputFormats, knownVariables) : []),
        ...(to ? validateFormat('to', to, catalog.outputFormats, knownVariables) : [error('to format is required.')]),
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
            issues.push(error('Preset name is required.'));
        } else if (seen.has(normalized)) {
            issues.push(error(`Preset name "${name}" is already used.`));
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
        return validateVariables(`${field} format`, value, knownVariables);
    }
    if (formats.length === 0 || formats.includes(parsePandocFormatValue(value).baseFormat)) return [];

    return [warning(`"${value}" is not in the installed Pandoc ${field} format list.`)];
}

function validateRequiredRows(rows: ProfileOptionRow[], catalog: PandocOptionCatalog): ValidationIssue[] {
    const fields = rows
        .filter(row => row.role !== 'input')
        .map(row => findOptionSpec(catalog, row.key)?.mapsTo);
    const missing = Object.entries(CORE_FIELDS)
        .filter(([field]) => !fields.includes(field as OptionField))
        .map(([, { row }]) => error(`${row} row is required.`));

    return rows.some(row => row.role === 'input') ? missing : [error('Input file row is required.'), ...missing];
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
        if (!spec) return [warning(`Unknown Pandoc option "${row.key}".`)];

        const issues = validateValue(row.value.trim(), spec, knownVariables);
        if (seen.has(spec)) issues.push(...validateRepetition(spec));
        seen.add(spec);
        return issues;
    });
}

function validateInputRow(value: string, knownVariables: string[]): ValidationIssue[] {
    return value ?
        validateVariables('input file', value, knownVariables) :
        [error('input file requires a value.')];
}

function validateValue(value: string, spec: OptionSpec, knownVariables: string[]): ValidationIssue[] {
    if (!value) {
        // An empty format is a problem of the whole command.
        const isOptional = spec.valueKind === 'none' || spec.mapsTo === 'from' || spec.mapsTo === 'to';
        return isOptional ? [] : [error(`${spec.key} requires a value.`)];
    }

    const issues: ValidationIssue[] = [];
    if (takesOnlyNumbers(spec) && !/^-?\d+$/.test(value)) {
        issues.push(error(`${spec.key} requires a number.`));
    }
    const { valueKind, values } = selectedAlternative(value, spec) ?? spec;
    if (valueKind === 'enum' && values?.length && !values.includes(value)) {
        issues.push(warning(`"${value}" is not a known value for ${spec.key}.`));
    }
    if (isPathKind(valueKind)) {
        issues.push(...validateVariables(spec.key, value, knownVariables));
    }
    return issues;
}

function validateRepetition(spec: OptionSpec): ValidationIssue[] {
    const coreField = spec.mapsTo && CORE_FIELDS[spec.mapsTo];
    if (coreField) {
        return [warning(`${coreField.label} is set more than once; Pandoc accepts this and the later value wins.`)];
    }
    return spec.repeatable ? [] : [warning(`${spec.key} is usually used only once.`)];
}

function validateVariables(label: string, value: string, knownVariables: string[]): ValidationIssue[] {
    const unknown = getExportTemplateVariableNames(value).filter(name => !knownVariables.includes(name));

    return unknown.length > 0 ?
        [warning(`${label} contains unresolved template variable(s): ${unknown.join(', ')}.`)] :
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
