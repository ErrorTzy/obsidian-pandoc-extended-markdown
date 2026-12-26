import { findOptionSpec, optionNames } from '../catalog/optionSpecs';
import { renderExportTemplate } from '../templates/template';
import type { ExportVariables } from '../export/types';
import type { PandocOptionCatalog, ProfileDraft, ProfileOptionRow } from '../types';

/**
 * One name for all ways to write an option: `-s`, `--standalone`, and `--standalone=true` are
 * `--standalone`. For the manual, `-s` and `--standalone[=true|false]` are two options with one text.
 */
export function longOptionName(catalog: PandocOptionCatalog, key: string): string {
    const name = key.trim().replace(/[= [].*$/, '');
    const spec = findOptionSpec(catalog, name);
    if (!spec) return name;

    const isLong = (item: string) => item.startsWith('--');
    return optionNames(spec).find(isLong) ??
        catalog.options.filter(({ description }) => description && description === spec.description)
            .flatMap(optionNames).find(isLong) ??
        name;
}

/** Splits `KEY=VALUE` or `KEY:VALUE` like Pandoc, for which `geometry` has the value `margin=2cm`. */
export function readNamedValue(text: string, name: string): string | undefined {
    const value = text.trim().replace(/^geometry=/, 'geometry:');
    if (value === name) return 'true';
    return value.startsWith(name) && /[:=]/.test(value.charAt(name.length)) ? value.slice(name.length + 1) : undefined;
}

/** The name in a value like `lang=de` of `--metadata` and `--variable`. */
export function namedValueKey(text: string): string {
    return text.trim().split(/[:=]/)[0];
}

/** The rows of one option, or of one of its named values such as the variable `papersize`. */
export function findOptionRows(
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    option: string,
    name?: string
): ProfileOptionRow[] {
    return draft.optionRows.filter(row => row.role !== 'input' &&
        longOptionName(catalog, row.key) === option &&
        (name === undefined || readNamedValue(row.value, name) !== undefined));
}

/** The option as it is in the command, with the values of its variables. */
export function describeRow(row: ProfileOptionRow, catalog: PandocOptionCatalog, variables: ExportVariables): string {
    const option = longOptionName(catalog, row.key);
    const value = renderExportTemplate(row.value.trim(), variables);
    if (!value) return option;
    return `${option}=${/[\s"'$&;|<>*?()]/.test(value) ? JSON.stringify(value) : value}`;
}

export function removeRows(draft: ProfileDraft, rows: ProfileOptionRow[]): void {
    draft.optionRows = draft.optionRows.filter(row => !rows.includes(row));
}
