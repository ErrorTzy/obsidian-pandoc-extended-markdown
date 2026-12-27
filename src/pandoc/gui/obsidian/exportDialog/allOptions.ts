import {
    CATEGORIES,
    findEntry,
    hasRemovedRows,
    isUsedFor,
    listPlannedRows,
    presetRows,
    removePlannedRow,
    removeRows,
    restorePlannedOption,
    restoreRemovedRows,
    rowsOfEntry,
    searchEntries,
    switchOption
} from '../../../core';
import { createButton } from '../modals/controls';
import { focusedIn, windowOf } from '../modals/ownWindow';
import { CommandView } from './commandView';
import { createFold, createIcon, createIconButton, keepFocus } from './elements';
import { FileOptions } from './fileOptions';
import { renderOffer } from './optionOffer';
import { OptionRowView } from './optionRowView';
import { UnknownOptionView } from './unknownOptionView';
import type { OptionEntry, PlannedRow, ProfileOptionRow } from '../../../core';
import type { ExportDialogPart, OptionsDialog } from './dialog';

/** `set` is the page “In use”. */
type PageId = 'set' | (typeof CATEGORIES)[number]['id'];

/** The list of what was found is built once for a word, and not for each of its letters. */
const SEARCH_DELAY_MS = 100;

/** What the user has opened. It outlives the elements, which are drawn anew. */
export interface AllOptionsState {
    page: PageId;
    query: string;
    /** The line whose details are shown, as `lineId()` names it. */
    openId?: string;
    /** Lines which were just added from the search, as `lineId()` names them. */
    newIds: Set<string>;
    /** Rows of options which are not in the preset, so that a field keeps what is typed into it. */
    unsetRows: Map<string, ProfileOptionRow>;
    /** Rows of options which the export adds for the note, by their id, so that they stay the same as well. */
    plannedRows: Map<string, ProfileOptionRow>;
    /** Rows of options which were just switched off. Their lines stay, so that they can be switched on again. */
    switchedOff: Map<string, ProfileOptionRow[]>;
    /** Repeatable options for which the user wants one more value. */
    adding: Set<string>;
    folds: Map<string, boolean>;
}

export function createAllOptionsState(folds: Map<string, boolean>): AllOptionsState {
    return {
        page: 'set', query: '', newIds: new Set(), unsetRows: new Map(), plannedRows: new Map(), switchedOff: new Map(),
        adding: new Set(), folds
    };
}

/** Every option of the installed Pandoc, in categories and with readable names. */
export class AllOptions implements ExportDialogPart {
    private readonly dialog: OptionsDialog;
    private readonly state: AllOptionsState;
    private readonly navEl: HTMLElement;
    private readonly listEl: HTMLElement;
    private readonly searchInput: HTMLInputElement;
    private readonly clearButton: HTMLElement;
    private readonly navButtons = new Map<PageId, { button: HTMLElement; count: HTMLElement }>();
    private parts: ExportDialogPart[] = [];
    private rowsByEntry = new Map<OptionEntry, ProfileOptionRow[]>();
    private unknownRows: ProfileOptionRow[] = [];
    private planned = new Map<ProfileOptionRow, PlannedRow>();
    /** The options which the export adds, as they were drawn. */
    private drawnPlan = '';
    private searchTimer?: number;

    constructor(
        parent: HTMLElement,
        dialog: OptionsDialog,
        state: AllOptionsState,
        private readonly commandNote?: string
    ) {
        this.dialog = dialog;
        this.state = state;
        const container = parent.createDiv({ cls: 'pem-export-all' });
        const search = container.createDiv({ cls: 'pem-export-search' });
        createIcon(search, 'search');
        this.searchInput = search.createEl('input', {
            type: 'text',
            attr: {
                placeholder: 'Search all options, type a flag, or paste arguments',
                'aria-label': 'Search all options',
                spellcheck: 'false'
            }
        });
        this.searchInput.value = state.query;
        this.clearButton = createIconButton(search, 'x', 'Clear search', () => this.search(''));
        const columns = container.createDiv({ cls: 'pem-export-columns' });
        this.navEl = columns.createEl('nav', { cls: 'pem-export-nav', attr: { 'aria-label': 'Categories' } });
        this.listEl = columns.createDiv({ cls: 'pem-export-list' });
        this.renderNav();
        this.connectSearch();
        this.listEl.addEventListener('focusout', () => windowOf(this.listEl).setTimeout(() => {
            if (this.listEl.isConnected && !focusedIn(this.listEl)) this.update();
        }));
        this.renderList();
    }

    update(): void {
        this.groupRows();
        const active = focusedIn(this.listEl);
        const isTyping = active !== null && active.instanceOf(HTMLInputElement) && active.type === 'text';
        // The plan comes later than a change. A field is not taken away while the user types.
        if (this.describePlan() !== this.drawnPlan && !isTyping) {
            this.renderList();
            return;
        }
        this.updateNav();
        this.parts.forEach(part => part.update());
    }

    /** Shows an option in its category, with its details. */
    showOption(id: string): void {
        const entry = this.dialog.entries.find(item => item.id === id);
        if (!entry) return;
        this.state.query = '';
        this.state.page = CATEGORIES.find(category => category.id === entry.category)?.id ?? 'advanced';
        this.groupRows();
        const count = this.rowsByEntry.get(entry)?.length ?? 0;
        if (entry.isRepeatable) this.state.adding.add(id);
        this.state.openId = lineId(entry, entry.isRepeatable ? count : 0);
        this.renderList();
        this.focusOption(this.state.openId);
    }

    private renderNav(): void {
        for (const { id, name } of [{ id: 'set' as const, name: 'In use' }, ...CATEGORIES]) {
            const button = this.navEl.createEl('button', { attr: { 'data-page': id } });
            button.createSpan({ text: name });
            this.navButtons.set(id, { button, count: button.createSpan({ cls: 'pem-export-count' }) });
            button.onclick = () => {
                Object.assign(this.state, { page: id, query: '', openId: undefined });
                this.state.newIds.clear();
                this.state.switchedOff.clear();
                this.renderList();
                this.listEl.scrollTop = 0;
            };
        }
    }

    private updateNav(): void {
        const { page, query } = this.state;
        for (const [id, { button, count }] of this.navButtons) {
            const rows = [...this.rowsByEntry].filter(([entry]) => id === 'set' || pageOf(entry) === id);
            const total = rows.reduce((sum, [, items]) => sum + items.length, 0) +
                (id === 'set' ? this.unknownRows.length : 0);
            count.setText(total > 0 ? String(total) : '');
            button.setAttribute('aria-current', String(id === page && !query.trim()));
        }
    }

    private connectSearch(): void {
        const { searchInput, state } = this;
        searchInput.oninput = () => {
            const ownWindow = windowOf(searchInput);
            state.query = searchInput.value;
            state.openId = undefined;
            ownWindow.clearTimeout(this.searchTimer);
            this.searchTimer = ownWindow.setTimeout(() => {
                if (this.listEl.isConnected) this.renderList();
            }, SEARCH_DELAY_MS);
        };
        searchInput.onkeydown = event => {
            if (event.key === 'Escape' && state.query) {
                event.stopPropagation();
                event.preventDefault();
                this.search('');
            }
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            // Enter is for what was typed, which the list may not show yet.
            if (this.searchTimer !== undefined) this.renderList();
            const target = this.listEl.querySelector<HTMLElement>('.pem-export-offer button, .pem-export-option-name');
            target?.click();
        };
    }

    private search(query: string): void {
        this.searchInput.value = query;
        this.state.query = query;
        this.renderList();
        this.searchInput.focus();
    }

    private readonly renderList = (): void => {
        windowOf(this.listEl).clearTimeout(this.searchTimer);
        this.searchTimer = undefined;
        this.groupRows();
        this.drawnPlan = this.describePlan();
        this.updateNav();
        this.clearButton.classList.toggle('is-hidden', !this.state.query);
        if (this.searchInput.value !== this.state.query) this.searchInput.value = this.state.query;
        // Where all options are in use, there is nothing to tell them from.
        this.listEl.classList.toggle('is-mixed', this.state.page !== 'set' || this.state.query.trim() !== '');
        const { scrollTop } = this.listEl;
        keepFocus(this.listEl, () => {
            this.listEl.empty();
            this.parts = [];
            if (this.state.query.trim()) this.renderResults(this.state.query);
            else if (this.state.page === 'set') this.renderSetPage();
            else this.renderCategory(this.state.page);
        });
        this.listEl.scrollTop = scrollTop;
    };

    private renderResults(query: string): void {
        const { catalog, controller, entries } = this.dialog;
        const found = searchEntries(entries, catalog, query, controller.fileType());
        const hasOffer = renderOffer(this.listEl, {
            dialog: this.dialog,
            query,
            hasResults: found.length > 0,
            onDone: rows => this.showNewRows(rows),
            onSuggest: name => this.search(name)
        });
        if (found.length === 0) {
            if (!hasOffer) {
                this.renderNote(`Nothing found for “${query.trim()}”. Try another word, for example “margin” or “cover”.`);
            }
            return;
        }
        this.renderHeading(this.listEl, found.length === 1 ? '1 option found' : `${found.length} options found`);
        for (const entry of found) this.renderEntry(this.listEl, entry);
    }

    private showNewRows(rows: ProfileOptionRow[]): void {
        const { state, dialog } = this;
        Object.assign(state, { query: '', page: 'set', openId: undefined });
        this.groupRows();
        const ids = [...this.rowsByEntry].flatMap(([entry, own]) => own.flatMap((row, index) =>
            rows.includes(row) ? [lineId(entry, entry.isSwitch ? 0 : index)] : []));
        state.newIds = new Set(ids);
        if (ids.length === 1) state.openId = ids[0];
        dialog.onChange();
        this.renderList();
        if (ids.length > 0) this.focusOption(ids[0]);
    }

    private renderSetPage(): void {
        const { dialog, listEl, state } = this;
        this.renderHeading(listEl, 'Files');
        this.parts.push(new FileOptions(listEl, dialog));
        for (const { id, name } of CATEGORIES) {
            const own = dialog.entries.filter(entry => pageOf(entry) === id && this.staysListed(entry));
            if (own.length === 0) continue;
            this.renderHeading(listEl, name);
            own.forEach(entry => this.renderEntry(listEl, entry));
        }
        this.renderUnknownRows();
        this.renderNote('To add an option, search for it above, or choose a category and give the option a value.');
        this.renderRestoreButton();
        this.parts.push(new CommandView(listEl, dialog, state.folds, this.commandNote));
    }

    /** For options which the plugin adds for a note, and which the user has removed. */
    private renderRestoreButton(): void {
        const { controller, onChange } = this.dialog;
        const draft = controller.presets.selectedDraft();
        if (!hasRemovedRows(draft)) return;
        const button = createButton(this.listEl, 'Bring back removed options of the plugin', () => {
            restoreRemovedRows(draft);
            onChange();
            this.renderList();
        });
        button.addClass('pem-export-restore');
    }

    private renderUnknownRows(): void {
        if (this.unknownRows.length === 0) return;
        const { pandocVersion } = this.dialog;
        this.renderHeading(this.listEl, `Not known to Pandoc${pandocVersion ? ` ${pandocVersion}` : ''}`)
            .createSpan({ cls: 'pem-export-heading-note', text: 'Still used, as written' });
        this.unknownRows.forEach((row, index) => {
            this.parts.push(new UnknownOptionView(this.listEl, {
                dialog: this.dialog, row, id: `unknown ${index}`, renderList: this.renderList
            }));
        });
    }

    private renderCategory(page: PageId): void {
        const { controller, entries } = this.dialog;
        const type = controller.fileType();
        const own = entries.filter(entry => pageOf(entry) === page);
        const isRare = (entry: OptionEntry) => entry.category !== page && !this.staysListed(entry);
        const isUseless = (entry: OptionEntry) => !isRare(entry) &&
            !isUsedFor(entry.usedFor, type) && !this.staysListed(entry);
        const { name } = CATEGORIES.find(({ id }) => id === page)!;

        this.renderHeading(this.listEl, name);
        own.filter(entry => !isRare(entry) && !isUseless(entry)).forEach(entry => this.renderEntry(this.listEl, entry));
        this.renderFold(`Not used for ${type.name}`, 'unused', own.filter(isUseless));
        this.renderFold('Old names, and options which only print information', 'rare', own.filter(isRare));
    }

    private renderFold(text: string, id: string, entries: OptionEntry[]): void {
        if (entries.length === 0) return;
        const { folds, openId } = this.state;
        if (entries.some(entry => openId !== undefined && isLineOf(entry, openId))) folds.set(id, true);
        const { body, element, summary } = createFold(this.listEl, text, folds, id);
        summary.createSpan({ cls: 'pem-export-count', text: String(entries.length) });
        const fill = () => {
            if (element.open && body.childElementCount === 0) entries.forEach(entry => this.renderEntry(body, entry));
        };
        element.addEventListener('toggle', fill);
        fill();
    }

    /** One line for each value, and one for an option which has none. */
    private renderEntry(container: HTMLElement, entry: OptionEntry): void {
        const { adding, unsetRows } = this.state;
        const own = this.rowsByEntry.get(entry) ?? [];
        if (entry.isSwitch && own.length > 0) {
            this.renderRow(container, entry, own, 0);
            return;
        }
        own.forEach((row, index) => this.renderRow(container, entry, [row], index));
        if (own.length === 0 || adding.has(entry.id)) {
            const row = unsetRows.get(entry.id) ?? { key: entry.option, value: '' };
            unsetRows.set(entry.id, row);
            this.renderRow(container, entry, [row], own.length);
        }
        if (entry.isRepeatable) this.renderAddButton(container, entry);
    }

    /** The styles only show it after a line with a value. */
    private renderAddButton(container: HTMLElement, entry: OptionEntry): void {
        const { adding } = this.state;
        const button = container.createEl('button', { cls: 'pem-export-add', text: '+ Add another' });
        button.setAttribute('aria-label', `Add another: ${entry.name}`);
        button.onclick = () => {
            this.groupRows();
            adding.add(entry.id);
            this.state.openId = lineId(entry, this.rowsByEntry.get(entry)?.length ?? 0);
            this.renderList();
            this.focusOption(this.state.openId);
        };
    }

    private renderRow(container: HTMLElement, entry: OptionEntry, rows: ProfileOptionRow[], index: number): void {
        const { state } = this;
        const id = lineId(entry, index);
        const planned = this.planned.get(rows[0]);
        this.parts.push(new OptionRowView(container, {
            dialog: this.dialog,
            entry,
            rows,
            planned: planned && {
                canRemove: planned.canRemove,
                remove: () => removePlannedRow(this.dialog.controller.presets.selectedDraft(), this.dialog.catalog, planned)
            },
            id,
            isOpen: state.openId === id,
            isNew: state.newIds.has(id),
            onToggle: () => {
                state.openId = state.openId === id ? undefined : id;
                this.renderList();
                this.findRow(id)?.element.scrollIntoView?.({ block: 'nearest' });
            },
            onSwitch: isOn => this.switchEntry(entry, rows[0], isOn),
            findRows: () => this.findRows(entry),
            renderList: this.renderList
        }));
    }

    private switchEntry(entry: OptionEntry, row: ProfileOptionRow, isOn: boolean): void {
        const { switchedOff } = this.state;
        const { catalog, controller } = this.dialog;
        const draft = controller.presets.selectedDraft();
        const removed = switchedOff.get(entry.id);
        if (isOn) switchedOff.delete(entry.id);
        else switchedOff.set(entry.id, entry.isSwitch ? this.findRows(entry) : [row]);

        // The plugin formats the citations without the option, so that the preset says whether it may.
        if (entry.option === '--citeproc' && controller.citationPlan()?.isAutomatic) {
            controller.changeCitations({ isOn });
            return;
        }
        // The export adds the option again, which the user had removed.
        if (isOn && restorePlannedOption(draft, entry.option)) {
            this.groupRows();
            // The note may no longer need it, but the user wants it.
            if (this.rowsByEntry.has(entry)) return;
        }
        const planned = [...this.planned].find(([other]) => findEntry(this.dialog.entries, catalog, other) === entry)?.[1];
        // The export shall not add the option.
        if (!isOn && planned) removePlannedRow(draft, catalog, planned);
        // An option with a value is in the preset with its row, or not.
        else if (!entry.isSwitch) {
            if (isOn) draft.optionRows.push(row);
            else removeRows(draft, [row]);
        // A switch which was just switched off comes back as it was written.
        } else if (isOn && removed && removed.length > 0) {
            removeRows(draft, this.findRows(entry));
            draft.optionRows.push(...removed);
        } else switchOption(draft, entry, this.findRows(entry), isOn);
    }

    /** Whether the option is in use, or was until a moment ago. */
    private staysListed(entry: OptionEntry): boolean {
        return this.rowsByEntry.has(entry) || this.state.switchedOff.has(entry.id);
    }

    private findRows(entry: OptionEntry): ProfileOptionRow[] {
        const { catalog, controller, entries } = this.dialog;
        return rowsOfEntry(controller.presets.selectedDraft(), entry, entries, catalog);
    }

    private focusOption(id: string): void {
        this.findRow(id)?.focus();
    }

    private findRow(id: string): OptionRowView | undefined {
        return this.parts.find((part): part is OptionRowView =>
            part instanceof OptionRowView && part.element.dataset.option === id);
    }

    private renderHeading(container: HTMLElement, text: string): HTMLElement {
        return container.createEl('h3', { cls: 'pem-export-heading', text });
    }

    private renderNote(text: string): void {
        this.listEl.createEl('p', { cls: 'pem-export-note', text });
    }

    private describePlan(): string {
        return [...this.planned.values()].map(({ id }) => id).join('\n');
    }

    /**
     * Finds out which rows belong to which option. Call it before reading `rowsByEntry`, `unknownRows` or
     * `planned`. It also forgets the rows of `state` which are in the preset now.
     */
    private groupRows(): void {
        const { controller, catalog, entries } = this.dialog;
        const draft = controller.presets.selectedDraft();
        const { adding, plannedRows, unsetRows } = this.state;
        this.rowsByEntry = new Map();
        this.unknownRows = [];
        const own = presetRows(draft, catalog);
        for (const row of own) {
            const entry = findEntry(entries, catalog, row);
            if (entry) this.rowsByEntry.set(entry, [...(this.rowsByEntry.get(entry) ?? []), row]);
            else this.unknownRows.push(row);
        }
        this.planned = new Map();
        for (const planned of listPlannedRows(draft, catalog, controller.plans())) {
            const row = plannedRows.get(planned.id) ?? { ...planned.row };
            const entry = findEntry(entries, catalog, row);
            // The user has just changed it, and the plan does not know that yet.
            const isReplaced = own.includes(row) || (entry && !entry.isRepeatable && this.rowsByEntry.has(entry));
            if (isReplaced) plannedRows.delete(planned.id);
            if (!entry || isReplaced) continue;
            plannedRows.set(planned.id, row);
            this.planned.set(row, planned);
            this.rowsByEntry.set(entry, [...(this.rowsByEntry.get(entry) ?? []), row]);
        }
        for (const [id, row] of unsetRows) {
            if (!draft.optionRows.includes(row)) continue;
            unsetRows.delete(id);
            adding.delete(id);
        }
    }
}

/** The name of a line of the list: an option has one for each of its values. */
function lineId(entry: OptionEntry, index: number): string {
    return `${entry.id} ${index}`;
}

function isLineOf(entry: OptionEntry, id: string): boolean {
    return id.startsWith(`${entry.id} `);
}

/** Old names and options which only print something are at the end of the last category. */
function pageOf({ category }: OptionEntry): PageId {
    return CATEGORIES.find(({ id }) => id === category)?.id ?? 'advanced';
}
