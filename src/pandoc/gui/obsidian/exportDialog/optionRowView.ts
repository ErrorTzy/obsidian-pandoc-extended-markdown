import {
    describeRow,
    entryRowValue,
    findPlannedValue,
    longOptionName,
    removePresetRows,
    removeRows,
    templateVariableNames,
    validateOptionRow
} from '../../../core';
import { createButton, showProblems } from '../modals/controls';
import { focusedIn } from '../modals/ownWindow';
import { createIconButton, findControl, setFocusKey } from './elements';
import { hasOptionalValue, renderOptionValue, unsetText } from './optionValue';
import type { OptionEntry, ProfileDraft, ProfileOptionRow } from '../../../core';
import type { ExportDialogPart, OptionsDialog } from './dialog';

export interface OptionRowConfig {
    dialog: OptionsDialog;
    entry: OptionEntry;
    /** The rows of a switch, or one row, which does not need to be in the preset. */
    rows: ProfileOptionRow[];
    /** Is there if the export adds the option for the note, so that it is not in the preset. */
    planned?: { canRemove: boolean; remove: () => void };
    /** Tells this line from others, also after the list was drawn anew. */
    id: string;
    isOpen: boolean;
    isNew: boolean;
    onToggle: () => void;
    /** Switches the option on or off. */
    onSwitch: (isOn: boolean) => void;
    /** The rows which the option has now. */
    findRows: () => ProfileOptionRow[];
    /** Draws the list of options anew. */
    renderList: () => void;
}

/** Options whose order counts. Lua filters are always before the others in the command. */
const ORDERED_OPTIONS = [['--lua-filter'], ['--filter', '--citeproc']];

/** An option in one line. The open one also tells what it means, and what is in the command. */
export class OptionRowView implements ExportDialogPart {
    readonly element: HTMLElement;
    private readonly config: OptionRowConfig;
    private readonly nameButton: HTMLElement;
    private readonly valueEl: HTMLElement;
    private readonly actionsEl: HTMLElement;
    private readonly problemsEl: HTMLElement;
    private codeEl?: HTMLElement;
    private rows: ProfileOptionRow[];
    /** What is used without a value from the preset. */
    private planned?: string;
    /** Where the row was in the preset, so that clearing and typing a value does not move it. */
    private place?: number;

    constructor(parent: HTMLElement, config: OptionRowConfig) {
        const { entry, id, isNew, isOpen, onToggle, rows } = config;
        this.config = config;
        this.rows = rows;
        this.planned = this.findPlanned();
        this.element = parent.createDiv({ cls: 'pem-export-option', attr: { 'data-option': id } });
        this.element.classList.toggle('is-open', isOpen);
        this.element.classList.toggle('is-new', isNew);
        const line = this.element.createDiv({ cls: 'pem-export-option-line' });
        this.nameButton = line.createEl('button', {
            cls: 'pem-export-option-name', text: entry.name, attr: { 'aria-expanded': String(isOpen) }
        });
        this.nameButton.onclick = onToggle;
        setFocusKey(this.nameButton, `name ${id}`);
        this.valueEl = line.createDiv({ cls: 'pem-export-option-value' });
        setFocusKey(this.valueEl, `value ${id}`);
        this.actionsEl = line.createDiv({ cls: 'pem-export-option-actions' });
        this.problemsEl = this.element.createDiv({ cls: 'pem-export-option-problems' });
        this.renderValue();
        if (isOpen) this.renderDetails();
        this.update();
    }

    update(): void {
        const { dialog } = this.config;
        const { catalog } = dialog;
        const planned = this.findPlanned();
        // A field stays as it is while the user types into it.
        if (planned !== this.planned && !focusedIn(this.valueEl)) {
            this.planned = planned;
            this.renderValue();
        }
        const { entry } = this;
        const draft = this.draft;
        const own = this.rows.filter(row => draft.optionRows.includes(row));
        const context = dialog.getTemplateContext();
        const wasSet = this.element.classList.contains('is-set');
        const isSet = own.length > 0 || this.config.planned !== undefined;
        this.element.classList.toggle('is-set', isSet);
        if (wasSet !== isSet || this.actionsEl.childElementCount === 0) this.renderActions(isSet);
        showProblems(this.problemsEl, own.flatMap(row => validateOptionRow(row, catalog, templateVariableNames(context))));
        this.codeEl?.setText(isSet ?
            (own.length > 0 ? own : this.rows).map(row => describeRow(row, catalog, context.variables)).join(' ') :
            `${entry.variable ? `${entry.option} ${entry.variable}` : entry.option}, ` +
                `default: ${entry.isSwitch ? entry.standard ?? 'Off' : unsetText(entry)}`);
    }

    focus(): void {
        (findControl(this.valueEl) ?? this.nameButton).focus();
        this.element.scrollIntoView?.({ block: 'nearest' });
    }

    private renderValue(): void {
        const { dialog, renderList } = this.config;
        const { entry } = this;
        const [row] = this.rows;
        this.valueEl.empty();
        renderOptionValue(this.valueEl, {
            entry,
            rows: this.rows,
            isPlanned: this.config.planned !== undefined,
            dialog: { ...dialog, render: renderList },
            setValue: value => {
                row.value = value ? entryRowValue(entry, value) : '';
                this.syncRow(row);
            },
            onRowChange: () => this.syncRow(row),
            onSwitch: isOn => {
                this.config.onSwitch(isOn);
                if (entry.isSwitch) this.rows = this.config.findRows();
                else renderList();
                dialog.onChange();
            }
        });
    }

    private renderDetails(): void {
        const { entry } = this.config;
        const details = this.element.createDiv({ cls: 'pem-export-option-details' });
        details.createDiv({ cls: 'pem-export-setting-description', text: entry.description });
        const tools = details.createDiv({ cls: 'pem-export-option-tools' });
        const ordered = ORDERED_OPTIONS.find(options => options.includes(entry.option));
        if (ordered) this.renderOrder(tools, ordered);
        this.codeEl = details.createEl('code');
        details.classList.toggle('has-tools', tools.childElementCount > 0);
        this.element.onkeydown = event => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.stopPropagation();
            event.preventDefault();
            this.config.onToggle();
        };
    }

    /** Pandoc runs filters one after the other. */
    private renderOrder(container: HTMLElement, options: string[]): void {
        const { catalog } = this.config.dialog;
        const draft = this.draft;
        const filters = draft.optionRows.filter(row =>
            options.includes(longOptionName(catalog, row.key)));
        const index = filters.indexOf(this.rows[0]);
        if (index < 0 || filters.length < 2) return;
        const addButton = (icon: string, label: string, other: ProfileOptionRow | undefined) => {
            createIconButton(container, icon, label, () => {
                const rows = [...draft.optionRows];
                const [from, to] = [rows.indexOf(this.rows[0]), rows.indexOf(other!)];
                [rows[from], rows[to]] = [rows[to], rows[from]];
                draft.optionRows = rows;
                this.config.dialog.onChange();
                this.config.renderList();
            }).disabled = other === undefined;
        };
        addButton('arrow-up', 'Run earlier', filters[index - 1]);
        addButton('arrow-down', 'Run later', filters[index + 1]);
    }

    private renderActions(isSet: boolean): void {
        const { entry, planned } = this.config;
        const hadFocus = focusedIn(this.actionsEl) !== null;
        this.actionsEl.empty();
        if (hadFocus) this.nameButton.focus();
        const isPlanned = planned && !this.rows.some(row => this.draft.optionRows.includes(row));
        if (!isSet || (isPlanned && !planned.canRemove)) return;
        if (entry.isRepeatable || isPlanned) createIconButton(this.actionsEl, 'trash-2', `Remove ${entry.name}`, () => this.remove());
        else createButton(this.actionsEl, 'Reset', () => this.remove(), `Reset ${entry.name}`);
    }

    private remove(): void {
        const { dialog, planned } = this.config;
        const own = this.rows.filter(row => this.draft.optionRows.includes(row));
        if (own.length > 0) removePresetRows(this.draft, dialog.catalog, own);
        else planned?.remove();
        dialog.onChange();
        this.config.renderList();
    }

    /** An option without a value is not set. */
    private syncRow(row: ProfileOptionRow): void {
        const draft = this.draft;
        const index = draft.optionRows.indexOf(row);
        if (hasOptionalValue(this.config.entry)) {
            this.config.dialog.onChange();
            return;
        }
        if (row.value.trim() && index < 0) {
            // Else the export would still add the one which was there before.
            if (this.config.planned && this.config.entry.isRepeatable) this.config.planned.remove();
            draft.optionRows.splice(this.place ?? draft.optionRows.length, 0, row);
        } else if (!row.value.trim() && index >= 0) {
            this.place = index;
            removeRows(draft, [row]);
        }
        this.config.dialog.onChange();
    }

    /** The option with what is really used in place of the default of Pandoc. */
    private get entry(): OptionEntry {
        const { entry } = this.config;
        return this.planned === undefined ? entry : { ...entry, standard: this.planned };
    }

    private findPlanned(): string | undefined {
        const { dialog, entry } = this.config;
        return findPlannedValue(entry, dialog.controller.plans());
    }

    private get draft(): ProfileDraft {
        return this.config.dialog.controller.presets.selectedDraft();
    }
}
