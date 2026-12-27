import { argRowId, readPlannedArgRows } from '../args/argRows';
import { BUNDLED_SYNTAX_FILTERS } from '../args/bundledSyntax';
import { findOptionSpec, isCoreOption } from '../catalog/optionSpecs';
import { readDraftCommandRows } from '../profileDraft';
import { findOptionRows, longOptionName, removeRows } from './optionRows';
import type { ExportPlans } from './plannedValues';
import type { PandocOptionCatalog, ProfileDraft, ProfileOptionRow } from '../types';

/** An option which the command has for this note, although the preset does not name it. */
export interface PlannedRow {
    id: string;
    row: ProfileOptionRow;
    /** Without some options there would be no file, so that they can only be changed. */
    canRemove: boolean;
}

const LUA_FILTER = '--lua-filter';
/** Pandoc runs these and the Lua filters in the order of the command. */
const OTHER_FILTERS = ['--filter', '--citeproc'];
/**
 * Which program makes a PDF, and with which fonts, sources, and style: what the plans for a PDF and
 * for the citations add under these names.
 */
const NEEDED_OPTIONS = ['--pdf-engine', '--variable', '--bibliography', '--csl'];

/** The options of the preset apart from the files and formats, which have a place of their own. */
export function presetRows(draft: ProfileDraft, catalog: PandocOptionCatalog): ProfileOptionRow[] {
    return draft.optionRows.filter(row => {
        const spec = findOptionSpec(catalog, row.key);
        return row.role !== 'input' && row.key.trim() !== '' && !(spec && isCoreOption(spec));
    });
}

/** The options which the export adds to those of the preset. They depend on the note. */
export function listPlannedRows(
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    { citations, format, pdf }: ExportPlans
): PlannedRow[] {
    const rowsOf = (args: string[] = []) => readPlannedArgRows(args).map(({ key, value }) => ({ key, value }));
    const isNeeded = ({ key }: ProfileOptionRow) => NEEDED_OPTIONS.includes(longOptionName(catalog, key));
    const optional = [...missingSyntaxFilters(draft, catalog).map(value => ({ key: '-L', value })), ...rowsOf(format?.args)];
    const others = [...rowsOf(citations?.args), ...rowsOf(pdf?.args)];
    return [
        ...optional.map(row => ({ id: argRowId(row), row, canRemove: true })),
        ...others.map(row => ({ id: argRowId(row), row, canRemove: !isNeeded(row) }))
    ].filter(({ id }) => !draft.withoutArgs?.includes(id));
}

/** Removes options of the preset. A filter of the plugin then also stays away. */
export function removePresetRows(draft: ProfileDraft, catalog: PandocOptionCatalog, rows: ProfileOptionRow[]): void {
    if (rows.some(row => isSyntaxFilter(row, catalog))) keepOnlyNamedFilters(draft, catalog);
    removeRows(draft, rows);
}

/** Leaves out something which the export would add. */
export function removePlannedRow(draft: ProfileDraft, catalog: PandocOptionCatalog, { id, row }: PlannedRow): void {
    if (isSyntaxFilter(row, catalog)) {
        keepOnlyNamedFilters(draft, catalog);
        removeRows(draft, draft.optionRows.filter(item => isSyntaxFilter(item, catalog) && item.value === row.value));
        return;
    }
    if (row.key === '--citeproc') draft.keepsCitations = true;
    else draft.withoutArgs = [...(draft.withoutArgs ?? []), id];
}

/** Lets the export add an option without a value again. Returns whether the user had removed it. */
export function restorePlannedOption(draft: ProfileDraft, option: string): boolean {
    if (!draft.withoutArgs?.includes(option)) return false;
    const others = draft.withoutArgs.filter(id => id !== option);
    draft.withoutArgs = others.length > 0 ? others : undefined;
    return true;
}

export function hasRemovedRows({ withoutArgs, withoutPluginSyntax, keepsCitations }: ProfileDraft): boolean {
    return withoutPluginSyntax === true || keepsCitations === true || (withoutArgs?.length ?? 0) > 0;
}

/** Lets the export add everything again. */
export function restoreRemovedRows(draft: ProfileDraft): void {
    draft.withoutArgs = undefined;
    draft.withoutPluginSyntax = undefined;
    draft.keepsCitations = undefined;
}

/** From now on, the preset names each filter which is used. They stay before the other filters, where the export runs them. */
function keepOnlyNamedFilters(draft: ProfileDraft, catalog: PandocOptionCatalog): void {
    const missing = missingSyntaxFilters(draft, catalog).map(value => ({ key: '-L', value }));
    const firstOther = draft.optionRows.findIndex(row =>
        row.role !== 'input' && OTHER_FILTERS.includes(longOptionName(catalog, row.key)));
    draft.optionRows.splice(firstOther < 0 ? draft.optionRows.length : firstOther, 0, ...missing);
    draft.withoutPluginSyntax = true;
}

function missingSyntaxFilters(draft: ProfileDraft, catalog: PandocOptionCatalog): string[] {
    const { from = '' } = readDraftCommandRows(draft.optionRows, catalog);
    const readsMarkdown = /^(?:markdown(?:[+-].*)?|\$\{fromFormat\}.*)$/.test(from);
    if (draft.withoutPluginSyntax || !readsMarkdown) return [];

    const named = findOptionRows(draft, catalog, LUA_FILTER).map(({ value }) => value.trim());
    return BUNDLED_SYNTAX_FILTERS.filter(filter => !named.includes(filter));
}

function isSyntaxFilter(row: ProfileOptionRow, catalog: PandocOptionCatalog): boolean {
    return longOptionName(catalog, row.key) === LUA_FILTER && BUNDLED_SYNTAX_FILTERS.includes(row.value);
}
