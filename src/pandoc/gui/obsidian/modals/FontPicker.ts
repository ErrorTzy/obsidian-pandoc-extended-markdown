import { createButton, createInput } from './controls';

export interface FontPickerConfig {
    /** What the font is for, such as “Font for Chinese”. */
    label: string;
    /** Some words which show the font. */
    sample: string;
    family: string;
    /** The fonts to choose from. It is called when the list opens, as it can take a moment. */
    listFonts: () => Promise<string[]>;
    onChoose: (family: string) => void;
}

/** The height of a row in `styles.css`. */
const ROW_HEIGHT = 40;
const VISIBLE_ROWS = 7;
/** Rows outside of the visible part, so that scrolling does not show gaps. */
const EXTRA_ROWS = 4;

let pickerCount = 0;

/**
 * Lets the user choose one of many fonts, each of which is drawn in itself. Only the visible rows
 * exist, as the browser has to load the font of each.
 */
export class FontPicker {
    private readonly config: FontPickerConfig;
    private readonly id: string;
    private readonly toggleButton: HTMLButtonElement;
    private readonly panel: HTMLElement;
    private family: string;
    private search?: HTMLInputElement;
    private listEl?: HTMLElement;
    private rowsEl?: HTMLElement;
    private families: string[] = [];
    private matches: string[] = [];
    private activeIndex = 0;

    constructor(container: HTMLElement, config: FontPickerConfig) {
        pickerCount += 1;
        this.id = `pem-pandoc-font-picker-${pickerCount}`;
        this.config = config;
        this.family = config.family;
        const element = container.createDiv({ cls: 'pem-pandoc-font-picker' });
        element.createEl('span', { cls: 'pem-pandoc-font-picker-label', text: config.label });
        this.toggleButton = createButton(element, '', () => this.toggle());
        this.toggleButton.classList.add('pem-pandoc-font-picker-button');
        this.toggleButton.setAttribute('aria-haspopup', 'listbox');
        this.panel = element.createDiv({ cls: 'pem-pandoc-font-picker-panel' });
        this.showChosen();
        this.close();
    }

    get isOpen(): boolean {
        return this.search !== undefined;
    }

    hasFocus(): boolean {
        return this.toggleButton.ownerDocument.activeElement === this.toggleButton;
    }

    focus(): void {
        this.toggleButton.focus();
    }

    open(): void {
        if (this.isOpen) return;
        this.toggleButton.setAttribute('aria-expanded', 'true');
        this.panel.empty();
        const search = createInput(this.panel, '', () => this.filter(), 'search', 'Search fonts');
        this.search = search;
        for (const [name, value] of Object.entries({
            role: 'combobox', 'aria-expanded': 'true', 'aria-controls': this.id, 'aria-label': 'Search fonts'
        })) search.setAttribute(name, value);
        search.onkeydown = event => this.onKey(event);
        this.listEl = this.panel.createDiv({
            cls: 'pem-pandoc-font-picker-list',
            attr: { id: this.id, role: 'listbox', 'aria-label': this.config.label }
        });
        this.listEl.onscroll = () => this.renderRows();
        this.rowsEl = this.listEl.createDiv();
        this.rowsEl.setText('Looking for fonts…');
        search.focus();
        void this.load(search);
    }

    close(): void {
        this.search = undefined;
        this.panel.empty();
        this.toggleButton.setAttribute('aria-expanded', 'false');
    }

    private toggle(): void {
        if (this.isOpen) this.close();
        else this.open();
    }

    private async load(search: HTMLInputElement): Promise<void> {
        const families = await this.config.listFonts();
        // Meanwhile it may be closed, or open again.
        if (this.search !== search) return;
        this.families = families;
        this.filter();
        this.panel.scrollIntoView?.({ block: 'nearest' });
    }

    private filter(): void {
        const words = (this.search?.value ?? '').toLowerCase().split(/\s+/);
        this.matches = this.families.filter(family => words.every(word => family.toLowerCase().includes(word)));
        this.setActive(Math.max(0, this.matches.indexOf(this.family)));
    }

    private onKey(event: KeyboardEvent): void {
        const last = this.matches.length - 1;
        const targets: Record<string, number> = {
            ArrowDown: this.activeIndex + 1,
            ArrowUp: this.activeIndex - 1,
            PageDown: this.activeIndex + VISIBLE_ROWS,
            PageUp: this.activeIndex - VISIBLE_ROWS
        };
        // An input method uses the same keys while it composes a word.
        if (event.isComposing) return;
        if (event.key in targets) {
            this.setActive(Math.min(Math.max(targets[event.key], 0), last));
        } else if (event.key === 'Enter') {
            if (this.matches[this.activeIndex]) this.choose(this.matches[this.activeIndex]);
        } else if (event.key === 'Escape') {
            this.close();
            this.toggleButton.focus();
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    }

    private choose(family: string): void {
        this.family = family;
        this.showChosen();
        this.close();
        this.toggleButton.focus();
        this.config.onChoose(family);
    }

    private setActive(index: number): void {
        this.activeIndex = index;
        const { listEl } = this;
        if (!listEl) return;
        const top = index * ROW_HEIGHT;
        const lowest = top - (VISIBLE_ROWS - 1) * ROW_HEIGHT;
        // The rows need their height before the list can scroll to one of them.
        this.renderRows();
        if (listEl.scrollTop > top) listEl.scrollTop = top;
        if (listEl.scrollTop < lowest) listEl.scrollTop = lowest;
        this.renderRows();
    }

    private renderRows(): void {
        const { listEl, rowsEl } = this;
        if (!listEl || !rowsEl) return;
        rowsEl.empty();
        rowsEl.setCssProps({ height: `${Math.max(this.matches.length, 1) * ROW_HEIGHT}px` });
        this.search?.setAttribute('aria-activedescendant', this.matches.length > 0 ? this.rowId(this.activeIndex) : '');
        if (this.matches.length === 0) {
            rowsEl.setText('No font found.');
            return;
        }

        const first = Math.max(0, Math.floor(listEl.scrollTop / ROW_HEIGHT) - EXTRA_ROWS);
        const visible = this.matches.slice(first, first + VISIBLE_ROWS + 2 * EXTRA_ROWS);
        visible.forEach((family, offset) => this.renderRow(rowsEl, family, first + offset));
    }

    private renderRow(container: HTMLElement, family: string, index: number): void {
        const row = container.createDiv({
            cls: `pem-pandoc-font-picker-row${index === this.activeIndex ? ' is-active' : ''}`,
            attr: {
                id: this.rowId(index),
                role: 'option',
                'aria-selected': String(family === this.family),
                'aria-setsize': String(this.matches.length),
                'aria-posinset': String(index + 1)
            }
        });
        row.setCssProps({ top: `${index * ROW_HEIGHT}px` });
        this.fillWithFont(row, family);
        // The search keeps the focus.
        row.onmousedown = event => event.preventDefault();
        row.onclick = () => this.choose(family);
    }

    private showChosen(): void {
        this.toggleButton.empty();
        this.fillWithFont(this.toggleButton, this.family);
        this.toggleButton.setAttribute('aria-label', `${this.config.label}: ${this.family}`);
    }

    private fillWithFont(element: HTMLElement, family: string): void {
        // The names of fonts which LaTeX can use have no quotes.
        element.setCssProps({ '--pem-pandoc-font': `"${family}"` });
        element.createEl('span', { cls: 'pem-pandoc-font-picker-name', text: family });
        element.createEl('span', { cls: 'pem-pandoc-font-picker-sample', text: this.config.sample });
    }

    private rowId(index: number): string {
        return `${this.id}-${index}`;
    }
}
