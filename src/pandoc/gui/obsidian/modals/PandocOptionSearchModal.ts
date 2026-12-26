import { Modal } from 'obsidian';

import {
    isCoreOption,
    optionLabel,
    optionValueTypeText,
    searchOptions,
    searchWords
} from '../../../core';
import type {
    OptionSpec,
    PandocOptionCatalog
} from '../../../core';

export class PandocOptionSearchModal extends Modal {
    private readonly catalog: PandocOptionCatalog;
    private readonly onChoose: (option: OptionSpec) => void;
    private confirmButton?: HTMLButtonElement;
    private query = '';
    private resultsEl?: HTMLElement;
    private selected?: OptionSpec;

    constructor(
        app: ConstructorParameters<typeof Modal>[0],
        catalog: PandocOptionCatalog,
        onChoose: (option: OptionSpec) => void
    ) {
        super(app);
        this.catalog = catalog;
        this.onChoose = onChoose;
    }

    onOpen(): void {
        this.modalEl.addClass('pem-pandoc-option-search-modal');
        this.titleEl.setText('Pandoc options');
        this.render();
    }

    onClose(): void {
        this.modalEl.removeClass('pem-pandoc-option-search-modal');
        this.contentEl.empty();
    }

    private render(): void {
        const content = this.contentEl;
        content.empty();
        const search = content.createDiv({ cls: 'pem-pandoc-option-search-box' });
        const input = search.createEl('input', {
            type: 'search',
            attr: { placeholder: 'Search, for example: page size' }
        });
        input.value = this.query;
        input.oninput = () => {
            this.query = input.value;
            this.renderResults();
        };
        this.confirmButton = search.createEl('button', { text: 'Confirm' });
        this.confirmButton.disabled = !this.selected;
        this.confirmButton.onclick = () => this.confirmSelected();
        this.resultsEl = content.createDiv({ cls: 'pem-pandoc-option-results' });
        this.renderResults();
        input.focus();
    }

    private renderResults(): void {
        if (!this.resultsEl) return;
        this.resultsEl.empty();
        this.renderHeader(this.resultsEl);
        const results = searchOptions(this.catalog, this.query, 120)
            .filter(result => !isCoreOption(result.option))
            .slice(0, 80);

        for (const { option } of results) {
            this.renderResult(this.resultsEl, option);
        }

        if (this.confirmButton) this.confirmButton.disabled = !this.selected;
    }

    private renderHeader(container: HTMLElement): void {
        const header = container.createDiv({ cls: 'pem-pandoc-option-result-header' });
        header.createEl('div', { text: 'Flag' });
        header.createEl('div', { text: 'Argument type' });
        header.createEl('div', { text: 'Description' });
    }

    private renderResult(container: HTMLElement, option: OptionSpec): void {
        const row = container.createDiv({
            cls: option === this.selected ? 'pem-pandoc-option-result is-selected' : 'pem-pandoc-option-result',
            attr: { title: option.description }
        });
        row.onclick = () => {
            this.selected = option;
            this.renderResults();
        };
        row.ondblclick = () => this.choose(option);
        this.renderHighlightedCell(row, 'pem-pandoc-option-result-key', optionLabel(option));
        row.createEl('div', {
            cls: 'pem-pandoc-option-result-type',
            text: optionValueTypeText(option)
        });
        this.renderHighlightedCell(
            row,
            'pem-pandoc-option-result-desc',
            option.description || option.valueKind
        );
    }

    private confirmSelected(): void {
        if (!this.selected) return;
        this.choose(this.selected);
    }

    private choose(option: OptionSpec): void {
        this.onChoose(option);
        this.close();
    }

    private renderHighlightedCell(row: HTMLElement, className: string, text: string): void {
        const cell = row.createEl('div', { cls: className });
        const ranges = matchRanges(text, this.query);
        let position = 0;

        for (const range of ranges) {
            if (range.start > position) {
                cell.appendChild(document.createTextNode(text.slice(position, range.start)));
            }
            cell.createEl('mark', {
                cls: 'pem-pandoc-option-search-highlight',
                text: text.slice(range.start, range.end)
            });
            position = range.end;
        }

        if (position < text.length) {
            cell.appendChild(document.createTextNode(text.slice(position)));
        }
    }
}

interface MatchRange {
    start: number;
    end: number;
}

function matchRanges(text: string, query: string): MatchRange[] {
    return mergeRanges(searchWords(query).flatMap(word => wordRanges(text, word)));
}

function wordRanges(text: string, word: string): MatchRange[] {
    const ranges: MatchRange[] = [];
    const normalizedText = text.toLowerCase();
    let position = 0;

    while (position < text.length) {
        const start = normalizedText.indexOf(word, position);
        if (start < 0) break;
        ranges.push({ start, end: start + word.length });
        position = start + word.length;
    }

    return ranges;
}

function mergeRanges(ranges: MatchRange[]): MatchRange[] {
    const sorted = [...ranges].sort((a, b) => a.start - b.start || b.end - a.end);
    const merged: MatchRange[] = [];

    for (const range of sorted) {
        const previous = merged.length > 0 ? merged[merged.length - 1] : undefined;
        if (previous && range.start <= previous.end) {
            previous.end = Math.max(previous.end, range.end);
        } else {
            merged.push({ ...range });
        }
    }

    return merged;
}
