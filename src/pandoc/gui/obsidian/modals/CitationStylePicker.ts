import { setIcon } from 'obsidian';

import { BUNDLED_STYLES, bundledStyleValue, CHINESE_STYLE_ID } from '../../../core';
import { createButton, createInput } from './controls';
import { showFailure } from '../notices';
import { renderStyleSample } from './styleSampleView';
import type { SampleLanguage, StyleEntry } from '../../../core';
import type { CitationFiles } from '../workspace/citationFiles';

export interface CitationStylePickerConfig {
    /** What the style is for. */
    label: string;
    files: CitationFiles;
    /** The chosen style. Its value is empty if the plugin chooses one. */
    style: Pick<StyleEntry, 'name' | 'value'>;
    /** The style which is used without a choice. */
    defaultStyle: string;
    /** The language of the samples. The styles for it are the first ones. */
    language: SampleLanguage;
    /** Offers to leave the choice to the plugin, with these words. */
    automatic?: string;
    onChoose: (value: string) => void;
    /**
     * Is called when the style of the settings has changed because its file was removed from the list or
     * replaced there. Then `style` can be another one, which only the owner of the picker can tell.
     */
    onFilesChange?: () => void;
}

const STYLES_URL = 'https://www.zotero.org/styles';
const PAGE_ROWS = 4;

let pickerCount = 0;

/** Lets the user choose a citation style by what it makes of a citation, and add files with other ones. */
export class CitationStylePicker {
    private readonly config: CitationStylePickerConfig;
    private readonly id: string;
    private readonly toggleButton: HTMLButtonElement;
    private readonly panel: HTMLElement;
    private search?: HTMLInputElement;
    private listEl?: HTMLElement;
    private ownStyles: StyleEntry[] = [];
    /** The styles which can be chosen, as they are shown. */
    private shown: Array<{ value: string; row: HTMLElement }> = [];
    private activeIndex = 0;

    constructor(container: HTMLElement, config: CitationStylePickerConfig) {
        pickerCount += 1;
        this.id = `pem-pandoc-style-picker-${pickerCount}`;
        this.config = config;
        const element = container.createDiv({ cls: 'pem-pandoc-style-picker' });
        this.toggleButton = createButton(
            element,
            '',
            () => this.isOpen ? this.close() : this.open(),
            `${config.label}: ${config.style.name}`
        );
        this.toggleButton.addClass('pem-pandoc-style-picker-button');
        this.toggleButton.setAttribute('aria-haspopup', 'listbox');
        this.toggleButton.setAttribute('data-control', 'style');
        this.toggleButton.createSpan({ cls: 'pem-pandoc-style-name', text: config.style.name });
        if (config.style.value) this.renderSample(this.toggleButton, config.style.value, true);
        this.panel = element.createDiv({ cls: 'pem-pandoc-style-picker-panel' });
        this.close();
    }

    get isOpen(): boolean {
        return this.search !== undefined;
    }

    focus(): void {
        this.toggleButton.focus();
    }

    open(): void {
        if (this.isOpen) return;
        this.toggleButton.setAttribute('aria-expanded', 'true');
        const search = createInput(this.panel, '', () => this.renderList(), 'search', 'Find a style');
        this.search = search;
        for (const [name, value] of Object.entries({
            role: 'combobox', 'aria-expanded': 'true', 'aria-controls': this.id, 'aria-label': 'Find a style'
        })) search.setAttribute(name, value);
        this.panel.onkeydown = event => this.onKey(event);
        this.listEl = this.panel.createDiv({
            cls: 'pem-pandoc-style-picker-list',
            attr: { id: this.id, role: 'listbox', 'aria-label': this.config.label }
        });
        this.renderFooter();
        this.renderList();
        search.focus();
        this.panel.scrollIntoView?.({ block: 'nearest' });
        void this.loadOwnStyles();
    }

    close(): void {
        this.search = undefined;
        this.panel.empty();
        this.toggleButton.setAttribute('aria-expanded', 'false');
    }

    private async loadOwnStyles(): Promise<void> {
        const { search } = this;
        const styles = await this.config.files.listOwnStyles();
        // Meanwhile it may be closed, or open again.
        if (!search || this.search !== search) return;
        this.ownStyles = styles;
        this.renderList();
    }

    private onKey(event: KeyboardEvent): void {
        // An input method uses the same keys while it composes a word.
        if (event.isComposing) return;
        const isSearch = event.target === this.search;
        const targets: Record<string, number> = {
            ArrowDown: this.activeIndex + 1,
            ArrowUp: this.activeIndex - 1,
            PageDown: this.activeIndex + PAGE_ROWS,
            PageUp: this.activeIndex - PAGE_ROWS
        };
        if (event.key === 'Escape') {
            this.close();
            this.focus();
        } else if (isSearch && event.key in targets) {
            this.setActive(Math.min(Math.max(targets[event.key], 0), this.shown.length - 1));
        } else if (isSearch && event.key === 'Enter') {
            const active = this.shown[this.activeIndex];
            if (active) this.choose(active.value);
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    }

    private choose(value: string): void {
        this.close();
        this.focus();
        this.config.onChoose(value);
    }

    private setActive(index: number): void {
        this.shown[this.activeIndex]?.row.removeClass('is-active');
        this.activeIndex = Math.max(index, 0);
        const active = this.shown[this.activeIndex];
        active?.row.addClass('is-active');
        active?.row.scrollIntoView?.({ block: 'nearest' });
        this.search?.setAttribute('aria-activedescendant', active?.row.id ?? '');
    }

    private renderList(): void {
        const { listEl, search } = this;
        if (!listEl || !search) return;
        const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        const matches = (entry: StyleEntry) => {
            const text = `${entry.name} ${entry.description} ${entry.value}`.toLowerCase();
            return words.every(word => text.includes(word));
        };
        const common = this.listCommonStyles().filter(matches);
        const own = this.ownStyles.filter(matches);

        listEl.empty();
        this.shown = [];
        if (common.length > 0) this.renderHeading(listEl, 'Common styles');
        for (const entry of common) this.renderEntry(listEl, entry);
        if (own.length > 0 || words.length === 0) this.renderHeading(listEl, 'Your files');
        for (const entry of own) this.renderOwnEntry(listEl, entry);
        if (this.ownStyles.length === 0 && words.length === 0) {
            this.renderNote(listEl, 'Files which you add are listed here.');
        }
        if (common.length + own.length === 0) {
            this.renderNote(listEl, `No style matches “${search.value.trim()}”. ` +
                'Get its .csl file from zotero.org/styles, and add it.');
        }
        const chosen = this.shown.findIndex(({ value }) => value === this.config.style.value);
        this.setActive(words.length === 0 ? chosen : 0);
    }

    private listCommonStyles(): StyleEntry[] {
        const { automatic, defaultStyle, language } = this.config;
        // Those for the language of the note come first.
        const styles = [
            ...BUNDLED_STYLES.filter(style => style.language === language),
            ...BUNDLED_STYLES.filter(style => style.language !== language)
        ];
        const entries = styles.map(({ id, name, use }) => {
            const value = bundledStyleValue(id);
            const remark = value !== defaultStyle || automatic ? '' :
                id === CHINESE_STYLE_ID && language === 'zh' ? ' Default for Chinese notes.' : ' Default.';
            return { value, name, description: remark ? `${use}.${remark}` : use };
        });
        return automatic ? [{ value: '', name: 'Automatic', description: automatic }, ...entries] : entries;
    }

    private renderHeading(container: HTMLElement, text: string): void {
        container.createDiv({ cls: 'pem-pandoc-style-heading', text, attr: { role: 'presentation' } });
    }

    private renderNote(container: HTMLElement, text: string): void {
        container.createEl('p', { cls: 'pem-pandoc-citation-note', text });
    }

    private renderEntry(container: HTMLElement, { description, name, trouble, value }: StyleEntry): void {
        const isChosen = value === this.config.style.value;
        const row = container.createDiv({
            cls: `pem-pandoc-style-row${trouble ? ' is-broken' : ''}`,
            attr: {
                id: `${this.id}-${this.listEl!.querySelectorAll('[role=option]').length}`,
                role: 'option',
                'aria-selected': String(isChosen),
                'aria-disabled': String(trouble !== undefined)
            }
        });
        row.createSpan({ cls: 'pem-pandoc-style-name', text: name });
        row.createSpan({ cls: 'pem-pandoc-style-use', text: description });
        if (isChosen) setIcon(row.createSpan({ cls: 'pem-pandoc-style-check' }), 'check');
        // The search keeps the focus.
        row.onmousedown = event => event.preventDefault();
        if (trouble) {
            row.createSpan({ cls: 'pem-pandoc-style-trouble', text: trouble });
            return;
        }
        if (value) this.renderSample(row, value);
        row.onclick = () => this.choose(value);
        this.shown.push({ value, row });
    }

    private renderOwnEntry(container: HTMLElement, entry: StyleEntry): void {
        const { files } = this.config;
        const element = container.createDiv({ cls: 'pem-pandoc-style-own', attr: { role: 'presentation' } });
        this.renderEntry(element, entry);
        const actions = element.createDiv({ cls: 'pem-pandoc-style-actions' });
        if (entry.isMissing) {
            createButton(actions, 'Find it…', () => this.changeFiles(() => files.addStyle(entry.value)),
                `Find the file of ${entry.name}`);
        }
        const remove = createButton(actions, '', () => this.changeFiles(() => files.removeStyle(entry.value)),
            `Remove ${entry.name} from the list`);
        remove.addClass('clickable-icon');
        setIcon(remove, 'trash-2');
    }

    /** Changes the list of own files, with which the style of the settings changes if it is one of them. */
    private changeFiles(change: () => Promise<unknown>): void {
        const { files, onFilesChange } = this.config;
        const before = files.settings.style;
        showFailure(change().then(async () => {
            if (files.settings.style !== before && onFilesChange) {
                onFilesChange();
                return;
            }
            await this.loadOwnStyles();
            this.search?.focus();
        }), 'The list of styles could not be changed');
    }

    private renderSample(container: HTMLElement, value: string, isShort = false): void {
        const { files, language } = this.config;
        const element = container.createSpan({ cls: 'pem-pandoc-style-samples' });
        void files.sample(value, language).then(sample => {
            if (sample) renderStyleSample(element, sample, isShort);
        });
    }

    private renderFooter(): void {
        const footer = this.panel.createDiv({ cls: 'pem-pandoc-style-footer' });
        createButton(footer, 'Add a .csl file…', () => void this.config.files.addStyle().then(value => {
            if (value !== undefined) this.choose(value);
        }));
        const note = footer.createEl('p', { cls: 'pem-pandoc-citation-note' });
        note.appendText('Styles for thousands of journals are at ');
        note.createEl('a', { text: 'zotero.org/styles', href: STYLES_URL });
        note.appendText('.');
    }
}
