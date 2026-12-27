import { Modal, Notice, Setting } from 'obsidian';

import {
    buildTemplateVariableContext,
    TEMPLATE_VARIABLE_NAME
} from '../../../core';
import { createIconButton } from '../exportDialog/elements';
import { askQuestion } from '../modals/choiceModal';
import { closeWithUnusedEscape } from '../modals/escapeKey';
import { createTemplateValueInput } from '../modals/PandocTemplateValueInput';
import { showFailure } from '../notices';
import { buildExampleVariables } from '../workspace/exportVariables';
import type { TemplateVariableContext } from '../../../core';
import type {
    ObsidianPandocGuiDependencies
} from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

interface EnvRowDraft {
    key: string;
    value: string;
}

interface AdvancedDraft {
    previewDebounceMs: number;
    suggestRuntimeEnvVariables: boolean;
    envRows: EnvRowDraft[];
}

/** As `normalizePandocExportSettings` limits the delay, so that the dialog shows what will be used. */
const PREVIEW_DELAY_MS = { min: 250, max: 5000 };
const SAVE_FAILURE = 'The settings could not be saved';

/** Nothing is saved until “Save”, as a variable is of no use while its name or value is half typed. */
export class PandocExportAdvancedSettingsModal extends Modal {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly draft: AdvancedDraft;
    /** The draft as it was opened, to know whether there is something to save. */
    private readonly opened: string;
    private isInUse = false;
    private isAsking = false;
    private releaseEscape?: () => void;

    constructor(
        plugin: PandocExportPlugin,
        dependencies: ObsidianPandocGuiDependencies
    ) {
        super(plugin.app);
        this.plugin = plugin;
        this.dependencies = dependencies;
        const settings = plugin.settings.pandocExport;
        this.draft = {
            previewDebounceMs: settings.preview.debounceMs,
            suggestRuntimeEnvVariables: settings.suggestRuntimeEnvVariables,
            envRows: Object.entries(settings.env)
                .map(([key, value]) => ({ key, value }))
        };
        this.opened = describeDraft(this.draft);
    }

    open(): void {
        super.open();
        this.isInUse = true;
        // Otherwise Escape closes the dialog while a value shows its suggestions.
        this.releaseEscape = closeWithUnusedEscape(this, () => this.close());
    }

    /** This is also called for Escape, the X, and a click outside. */
    close(): void {
        if (describeDraft(this.draft) === this.opened) this.closeNow();
        else showFailure(this.askThenClose(), SAVE_FAILURE);
    }

    onOpen(): void {
        this.modalEl.addClass('pem-pandoc-advanced-settings-modal');
        this.titleEl.setText('Advanced Pandoc settings');
        this.render();
    }

    onClose(): void {
        this.modalEl.removeClass('pem-pandoc-advanced-settings-modal');
        this.contentEl.empty();
    }

    private render(): void {
        this.contentEl.empty();
        this.renderPreviewDelaySetting();
        this.renderRuntimeEnvToggle();
        this.renderEnvEditor();
        this.renderActions();
    }

    private renderPreviewDelaySetting(): void {
        const { min, max } = PREVIEW_DELAY_MS;
        new Setting(this.contentEl)
            .setName('Preview refresh delay')
            .setDesc(`How long the preview waits after a change, in milliseconds (${min} to ${max}).`)
            .addText(text => {
                text.setValue(String(this.draft.previewDebounceMs)).onChange(value => {
                    const parsed = Number.parseInt(value, 10);
                    if (Number.isFinite(parsed)) this.draft.previewDebounceMs = Math.max(min, Math.min(max, parsed));
                });
                // What was typed can be outside of the limits, or no number.
                text.inputEl.addEventListener('blur', () => text.setValue(String(this.draft.previewDebounceMs)));
            });
    }

    /** The setting is not only for the suggestions: without it, an export does not fill in these variables either. */
    private renderRuntimeEnvToggle(): void {
        new Setting(this.contentEl)
            .setName('Use environment variables in presets')
            .setDesc(
                'Presets can then contain variables of your system such as ${HOME}, and the fields suggest them ' +
                'with their values, which can be secret. Without it, such a variable stays as it is written.'
            )
            .addToggle(toggle => toggle
                .setValue(this.draft.suggestRuntimeEnvVariables)
                .onChange(value => {
                    this.draft.suggestRuntimeEnvVariables = value;
                    this.render();
                }));
    }

    private renderEnvEditor(): void {
        const section = this.contentEl.createDiv({ cls: 'pem-pandoc-env-editor' });
        section.createEl('h3', { text: 'Pandoc process environment' });
        const table = section.createDiv({ cls: 'pem-pandoc-env-table' });
        const header = table.createDiv({ cls: 'pem-pandoc-env-row pem-pandoc-env-header' });
        header.createEl('span', { text: 'Variable' });
        header.createEl('span', { text: 'Value' });
        header.createEl('span', { text: '' });

        for (const row of this.draft.envRows) {
            this.renderEnvRow(table, row);
        }

        new Setting(section)
            .addButton(button => button
                .setButtonText('Add variable')
                .onClick(() => {
                    this.draft.envRows.push({ key: '', value: '' });
                    this.render();
                }));
    }

    private renderEnvRow(container: HTMLElement, row: EnvRowDraft): void {
        const rowEl = container.createDiv({ cls: 'pem-pandoc-env-row' });
        const keyInput = rowEl.createEl('input', {
            attr: {
                type: 'text',
                placeholder: 'TEXINPUTS'
            }
        });
        keyInput.value = row.key;
        keyInput.oninput = () => {
            row.key = keyInput.value;
        };

        const valueCell = rowEl.createDiv({ cls: 'pem-pandoc-env-value-cell' });
        createTemplateValueInput(valueCell, {
            // Windows separates the folders of a list with `;`.
            placeholder: `\${pluginDir}/textemplate/${this.dependencies.system.pathDelimiter()}`,
            getValue: () => row.value,
            onInput: value => {
                row.value = value;
            },
            getTemplateContext: () => this.templateContext(),
            fadeVaultDir: true
        });
        const actions = rowEl.createDiv({ cls: 'pem-pandoc-env-row-actions' });
        createIconButton(actions, 'x', 'Remove variable', () => {
            this.draft.envRows = this.draft.envRows.filter(item => item !== row);
            this.render();
        });
    }

    private renderActions(): void {
        new Setting(this.contentEl)
            .addButton(button => button
                .setButtonText('Cancel')
                .onClick(() => this.closeNow()))
            .addButton(button => button
                .setButtonText('Save')
                .setCta()
                .onClick(() => showFailure(this.save().then(isSaved => {
                    if (isSaved) this.closeNow();
                }), SAVE_FAILURE)));
    }

    /** Returns whether the draft could be saved. Otherwise it has told the user why. */
    private async save(): Promise<boolean> {
        const env = validateEnvRows(this.draft.envRows);
        if (!env) return false;
        const settings = this.plugin.settings.pandocExport;

        settings.suggestRuntimeEnvVariables = this.draft.suggestRuntimeEnvVariables;
        settings.preview.debounceMs = this.draft.previewDebounceMs;
        settings.env = env;
        await this.plugin.saveSettings();
        return true;
    }

    private closeNow(): void {
        if (!this.isInUse) return;
        this.isInUse = false;
        this.releaseEscape?.();
        super.close();
    }

    private async askThenClose(): Promise<void> {
        if (this.isAsking) return;
        this.isAsking = true;
        const answer = await askQuestion(this.app, {
            title: 'Save your changes?',
            text: 'The advanced settings have changes which are not saved.',
            choices: [
                { value: 'save', text: 'Save', kind: 'mod-cta' },
                { value: 'discard', text: 'Discard', kind: 'mod-warning' },
                { value: 'keep', text: 'Keep editing' }
            ]
        });
        this.isAsking = false;

        if (answer === 'discard' || (answer === 'save' && await this.save())) this.closeNow();
    }

    private templateContext(): TemplateVariableContext {
        const settings = this.plugin.settings.pandocExport;
        const { runtimeEnv, system } = this.dependencies;
        const variables = buildExampleVariables({
            app: this.plugin.app,
            manifest: this.plugin.manifest,
            settings,
            profile: settings.profiles[0],
            system
        });

        return buildTemplateVariableContext(
            variables,
            this.draft.suggestRuntimeEnvVariables ? runtimeEnv : {}
        );
    }
}

/** Rows without a name and a value are not saved, so that they are no change. */
function describeDraft({ envRows, ...others }: AdvancedDraft): string {
    return JSON.stringify({ ...others, envRows: envRows.filter(({ key, value }) => key.trim() || value) });
}

function validateEnvRows(rows: EnvRowDraft[]): Record<string, string> | undefined {
    const env: Record<string, string> = {};
    const seen = new Set<string>();

    for (const row of rows) {
        const key = row.key.trim();
        if (!key && row.value === '') continue;
        if (!key) {
            new Notice('Give each value the name of its variable.');
            return undefined;
        }
        if (!TEMPLATE_VARIABLE_NAME.test(key)) {
            new Notice(`Invalid environment variable name: ${key}`);
            return undefined;
        }
        if (seen.has(key)) {
            new Notice(`Duplicate environment variable name: ${key}`);
            return undefined;
        }

        seen.add(key);
        env[key] = row.value;
    }

    return env;
}
