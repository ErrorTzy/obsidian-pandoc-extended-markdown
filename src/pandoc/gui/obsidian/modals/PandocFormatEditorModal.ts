import { App, Modal, Setting } from 'obsidian';

import {
    getFormatExtensionChoices,
    parsePandocFormatValue,
    renderExportTemplate
} from '../../../core';
import { createSelect } from './controls';
import type {
    ExportVariables,
    OptionField,
    PandocOptionCatalog,
    ProfileOptionRow
} from '../../../core';

type Modifier = ReturnType<typeof parsePandocFormatValue>['modifiers'][number];

export interface PandocFormatEditorModalConfig {
    row: ProfileOptionRow;
    /** Which formats can be chosen: those of the input, of the output, or all. */
    field?: OptionField;
    catalog: PandocOptionCatalog;
    variables: ExportVariables;
    onApply(value: string): void;
}

export class PandocFormatEditorModal extends Modal {
    private readonly config: PandocFormatEditorModalConfig;
    /** The format as the value writes it, which can be a variable such as `${fromFormat}`. */
    private base: string;
    /**
     * The extensions which the value itself switches on or off. Those which a variable brings for
     * this note are not among them, as another note has others.
     */
    private modifiers: Modifier[];
    private valueEl?: HTMLElement;
    private activeExtensionName?: string;

    constructor(app: App, config: PandocFormatEditorModalConfig) {
        super(app);
        this.config = config;

        const { baseFormat, modifiers } = parsePandocFormatValue(config.row.value);
        this.base = baseFormat;
        this.modifiers = modifiers;
    }

    onOpen(): void {
        this.modalEl.addClass('pem-pandoc-format-modal');
        this.titleEl.setText('Pandoc format');
        this.render();
    }

    onClose(): void {
        this.modalEl.removeClass('pem-pandoc-format-modal');
        this.contentEl.empty();
    }

    private render(): void {
        this.contentEl.empty();
        const panel = this.contentEl.createDiv({ cls: 'pem-pandoc-format-panel' });
        this.renderFormatColumn(panel);
        this.renderExtensionColumn(panel);
        this.updateValue();
    }

    private renderFormatColumn(container: HTMLElement): void {
        const column = container.createDiv({ cls: 'pem-pandoc-format-column' });
        const field = column.createDiv({ cls: 'pem-pandoc-format-field' });
        field.createEl('label', { text: 'Format' });
        const formats = this.availableFormats();
        const { baseFormat } = parsePandocFormatValue(this.resolvedBase());
        const unknownFormats = baseFormat && !formats.includes(baseFormat) ? [baseFormat] : [];
        const select = createSelect(
            field,
            [...formats, ...unknownFormats].map(format => ({ value: format, text: format })),
            { label: 'Base pandoc format' }
        );
        select.value = baseFormat;
        select.onchange = () => {
            this.base = select.value;
            this.modifiers = [];
            this.render();
        };

        const preview = column.createDiv({ cls: 'pem-pandoc-format-preview' });
        preview.createEl('div', { cls: 'pem-pandoc-command-label', text: 'Preview' });
        this.valueEl = preview.createEl('code');

        new Setting(column.createDiv({ cls: 'pem-pandoc-format-footer' }))
            .addButton(button => button
                .setButtonText('Cancel')
                .onClick(() => this.close()))
            .addButton(button => button
                .setButtonText('Confirm')
                .setCta()
                .onClick(() => {
                    this.config.onApply(this.rawValue());
                    this.close();
                }));
    }

    private renderExtensionColumn(container: HTMLElement): void {
        const column = container.createDiv({ cls: 'pem-pandoc-extension-column' });
        column.createEl('h3', { text: 'Extensions' });

        const choices = getFormatExtensionChoices(this.config.catalog, this.resolvedValue());
        if (choices.length === 0) {
            column.createEl('p', {
                cls: 'pem-pandoc-extension-empty',
                text: 'No runtime extension metadata is available for this format.'
            });
            return;
        }

        const list = column.createDiv({ cls: 'pem-pandoc-format-extension-list' });
        this.renderExtensionSection(list, 'Compatible', choices.filter(choice =>
            choice.state === 'compatible' || choice.state === 'enabled'));
        this.renderExtensionSection(list, 'Included', choices.filter(choice => choice.state === 'included'));
        this.renderExtensionSection(list, 'Incompatible', choices.filter(choice => choice.state === 'incompatible'));
        this.renderExtensionDetail(column, choices);
    }

    private renderExtensionSection(
        container: HTMLElement,
        title: string,
        choices: ReturnType<typeof getFormatExtensionChoices>
    ): void {
        if (choices.length === 0) return;

        const section = container.createDiv({ cls: 'pem-pandoc-format-extension-section' });
        section.createEl('div', { cls: 'pem-pandoc-format-extension-heading', text: title });
        for (const choice of choices) {
            const row = section.createDiv({
                cls: `pem-pandoc-format-extension is-${choice.state}`
            });
            const checkbox = row.createEl('input', { type: 'checkbox' });
            checkbox.checked = choice.checked;
            checkbox.disabled = !choice.editable;
            checkbox.onchange = () => {
                this.updateSelectedExtension(choice.name, checkbox.checked);
            };
            row.onclick = event => {
                if (!choice.editable || event.target === checkbox) return;
                checkbox.checked = !checkbox.checked;
                this.updateSelectedExtension(choice.name, checkbox.checked);
            };
            row.createEl('span', { cls: 'pem-pandoc-format-extension-name', text: choice.name });
            this.renderExtensionHelpButton(row, choice);
        }
    }

    private renderExtensionHelpButton(
        row: HTMLElement,
        choice: ReturnType<typeof getFormatExtensionChoices>[number]
    ): void {
        const button = row.createEl('button', {
            cls: 'pem-pandoc-extension-help',
            text: '?',
            attr: {
                type: 'button',
                'aria-label': `Show ${choice.name} extension description`
            }
        });
        button.disabled = !choice.description;
        button.onclick = event => {
            event.preventDefault();
            event.stopPropagation();
            this.activeExtensionName = choice.name;
            this.render();
        };
    }

    private renderExtensionDetail(
        container: HTMLElement,
        choices: ReturnType<typeof getFormatExtensionChoices>
    ): void {
        const choice = choices.find(item => item.name === this.activeExtensionName);
        if (!choice?.description) return;

        const panel = container.createDiv({ cls: 'pem-pandoc-extension-detail' });
        const header = panel.createDiv({ cls: 'pem-pandoc-extension-detail-header' });
        header.createEl('code', { text: choice.name });
        header.createEl('span', {
            cls: `pem-pandoc-extension-detail-state is-${choice.state}`,
            text: choice.state
        });
        panel.createEl('p', { text: choice.description });
    }

    /** Writes the extension only if the format, with what its variable brings, does not have it so already. */
    private updateSelectedExtension(name: string, checked: boolean): void {
        this.modifiers = this.modifiers.filter(modifier => modifier.name !== name);
        const isCheckedAnyway = getFormatExtensionChoices(this.config.catalog, this.resolvedBase())
            .some(choice => choice.name === name && choice.checked);
        if (checked !== isCheckedAnyway) this.modifiers.push({ operator: checked ? '+' : '-', name });
        this.render();
    }

    private availableFormats(): string[] {
        if (this.config.field === 'from') return this.config.catalog.inputFormats;
        if (this.config.field === 'to') return this.config.catalog.outputFormats;
        return Array.from(new Set([
            ...this.config.catalog.inputFormats,
            ...this.config.catalog.outputFormats
        ])).sort();
    }

    private rawValue(): string {
        return this.composeValue(this.base);
    }

    /** The format for this note, with the variables filled in. */
    private resolvedValue(): string {
        return this.composeValue(this.resolvedBase());
    }

    private resolvedBase(): string {
        return renderExportTemplate(this.base, this.config.variables);
    }

    private composeValue(base: string): string {
        return base + this.modifiers.map(({ operator, name }) => operator + name).join('');
    }

    private updateValue(): void {
        this.valueEl?.setText(this.rawValue());
    }
}
