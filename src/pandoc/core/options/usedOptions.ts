import { argRowId, readArgRows } from '../args/argRows';
import { BUNDLED_SYNTAX_FILTERS } from '../args/bundledSyntax';
import { findOptionSpec, isCoreOption } from '../catalog/optionSpecs';
import { readDraftCommandRows } from '../profileDraft';
import { longOptionName, removeRows } from './optionRows';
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
/** Which program makes a PDF, and with which fonts, sources, and style. */
const NEEDED_OPTIONS = ['--pdf-engine', '-V', '--bibliography', '--csl'];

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
    const args = [...(format?.args ?? []), ...(citations?.args ?? []), ...(pdf?.args ?? [])];
    return [
        ...missingSyntaxFilters(draft, catalog).map(value => ({ key: '-L', value })),
        ...readArgRows(args).map(({ key, value }) => ({ key, value }))
    ]
        .filter(row => !draft.withoutArgs?.includes(argRowId(row)))
        .map(row => ({ id: argRowId(row), row, canRemove: !NEEDED_OPTIONS.includes(row.key) }));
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

/** From now on, the preset names each filter which is used. */
function keepOnlyNamedFilters(draft: ProfileDraft, catalog: PandocOptionCatalog): void {
    const missing = missingSyntaxFilters(draft, catalog);
    draft.optionRows.push(...missing.map(value => ({ key: '-L', value })));
    draft.withoutPluginSyntax = true;
}

function missingSyntaxFilters(draft: ProfileDraft, catalog: PandocOptionCatalog): string[] {
    const { from = '', luaFilters } = readDraftCommandRows(draft.optionRows, catalog);
    const readsMarkdown = /^(?:markdown(?:[+-].*)?|\$\{fromFormat\}.*)$/.test(from);
    return draft.withoutPluginSyntax || !readsMarkdown ?
        [] :
        BUNDLED_SYNTAX_FILTERS.filter(filter => !luaFilters.includes(filter));
}

function isSyntaxFilter(row: ProfileOptionRow, catalog: PandocOptionCatalog): boolean {
    return longOptionName(catalog, row.key) === LUA_FILTER && BUNDLED_SYNTAX_FILTERS.includes(row.value);
}
