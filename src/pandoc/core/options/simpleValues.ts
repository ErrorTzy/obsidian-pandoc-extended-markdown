import { findOptionRows, longOptionName, readNamedValue, removeRows } from './optionRows';
import type { PandocOptionCatalog, ProfileDraft, ProfileOptionRow } from '../types';
import type { SimpleControl } from './simpleControls';

/** What makes a complete document by its meaning. */
const COMPLETE_DOCUMENT_OPTIONS = ['--standalone', '--embed-resources', '--self-contained'];
/** What the manual says of the other options which do, such as `--template` and `--include-in-header`. */
const IMPLIES_STANDALONE = /Implies --standalone/;

/** What a control of “Simple” shows for the rows of a preset. */
export type SimpleValue =
    | { kind: 'choice'; id: string }
    | { kind: 'file'; path: string }
    /** Something which the control cannot express. It stays until the user chooses something else. */
    | { kind: 'custom'; text: string };

export function readSimpleValue(
    draft: ProfileDraft,
    control: SimpleControl,
    catalog: PandocOptionCatalog
): SimpleValue {
    const rows = ownRows(draft, control, catalog);
    const conflicts = conflictingRows(draft, control, catalog);
    if (conflicts.length > 0) return custom([...conflicts, ...rows].map(({ value }) => value));

    const values = rows.map(({ value }) => control.name === undefined ? value.trim() : readNamedValue(value, control.name)!);
    if (values.length === 0) {
        const impliedBy = impliedRows(draft, control, catalog);
        return { kind: 'choice', id: impliedBy.length > 0 ? 'on' : withoutRow(control).id };
    }
    // The last one wins for toggles, while other options collect their values.
    const value = values[values.length - 1];
    if (values.length > 1 && control.kind !== 'toggle') return custom(values);

    const choice = control.choices.find(item => item.value === value || item.alsoValues?.includes(value));
    if (choice) return { kind: 'choice', id: choice.id };
    return control.kind === 'file' && value ? { kind: 'file', path: value } : custom([value]);
}

/** Does what the user has chosen, also instead of something custom. */
export function writeSimpleValue(
    draft: ProfileDraft,
    control: SimpleControl,
    value: Exclude<SimpleValue, { kind: 'custom' }>,
    catalog: PandocOptionCatalog
): void {
    const text = value.kind === 'file' ? value.path : control.choices.find(({ id }) => id === value.id)?.value;
    const implied = impliedRows(draft, control, catalog);
    const [first, ...others] = ownRows(draft, control, catalog);
    removeRows(draft, [...others, ...implied, ...conflictingRows(draft, control, catalog)]);
    // `--self-contained` also means this.
    if (implied.length > 0 && findOptionRows(draft, catalog, '--standalone').length === 0) {
        draft.optionRows.push({ key: '-s', value: '' });
    }

    if (text === undefined) {
        if (first) removeRows(draft, [first]);
        return;
    }
    const rowValue = control.name === undefined ? text : `${control.name}=${text}`;
    if (first) first.value = rowValue;
    else draft.optionRows.push({ key: control.option, value: rowValue });
}

/** Whether Pandoc does what the control says. A table of contents, for example, needs a complete document. */
export function canUseSimpleControl(
    draft: ProfileDraft,
    control: SimpleControl,
    catalog: PandocOptionCatalog,
    isAlwaysComplete: boolean
): boolean {
    if (!control.needsStandalone || isAlwaysComplete) return true;
    const isOn = (option: string) => {
        const rows = findOptionRows(draft, catalog, option);
        return rows.length > 0 && rows[rows.length - 1].value.trim() !== 'false';
    };
    const implied = catalog.options.filter(({ description }) => IMPLIES_STANDALONE.test(description))
        .map(({ key }) => longOptionName(catalog, key));
    return [...COMPLETE_DOCUMENT_OPTIONS, ...implied].some(isOn);
}

function ownRows(draft: ProfileDraft, control: SimpleControl, catalog: PandocOptionCatalog): ProfileOptionRow[] {
    return findOptionRows(draft, catalog, control.option, control.name)
        .filter(row => !control.conflicts?.test(row.value.trim()));
}

function conflictingRows({ optionRows }: ProfileDraft, control: SimpleControl, catalog: PandocOptionCatalog) {
    const { conflicts, option } = control;
    if (!conflicts) return [];
    return findOptionRows({ optionRows } as ProfileDraft, catalog, option)
        .filter(({ value }) => conflicts.test(value.trim().replace(/^geometry=/, 'geometry:')));
}

function impliedRows(draft: ProfileDraft, control: SimpleControl, catalog: PandocOptionCatalog): ProfileOptionRow[] {
    return (control.impliedBy ?? []).flatMap(option => findOptionRows(draft, catalog, option))
        .filter(({ value }) => value.trim() !== 'false');
}

function withoutRow({ choices }: SimpleControl) {
    return choices.find(({ value }) => value === undefined) ?? choices[0];
}

function custom(values: string[]): SimpleValue {
    return { kind: 'custom', text: values.join(', ') };
}
