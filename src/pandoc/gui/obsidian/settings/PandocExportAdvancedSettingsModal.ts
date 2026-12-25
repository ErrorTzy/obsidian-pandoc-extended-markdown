import { Modal, Notice, Setting } from 'obsidian';

import {
    buildTemplateVariableContext,
    TEMPLATE_VARIABLE_NAME
} from '../../../core';
import { createTemplateValueInput } from '../modals/PandocTemplateValueInput';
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

export class PandocExportAdvancedSettingsModal extends Modal {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly draft: AdvancedDraft;

    constructor(
        plugin: PandocExportPlugin,
        dependencies: ObsidianPandocGuiDependencies
    ) {
        super(plugin.app);
        this.plugin = plugin;
        this.dependencies = dependencies;
        const settings = plugin.settings.pandocExport;
        this.draft = {
            previewDebounceMs: settings?.preview.debounceMs ?? 700,
            suggestRuntimeEnvVariables: settings?.suggestRuntimeEnvVariables === true,
            envRows: Object.entries(settings?.env ?? {})
                .map(([key, value]) => ({ key, value }))
        };
    }

    onOpen(): void {
        this.modalEl.addClass('pem-pandoc-advanced-settings-modal');
        // eslint-disable-next-line obsidianmd/ui/sentence-case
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
        new Setting(this.contentEl)
            .setName('Preview refresh delay')
            .setDesc('Milliseconds to wait after command edits before refreshing.')
            .addText(text => text
                .setValue(String(this.draft.previewDebounceMs))
                .onChange(value => {
                    const parsed = Number.parseInt(value, 10);
                    if (Number.isFinite(parsed)) {
                        this.draft.previewDebounceMs = Math.max(250, Math.min(5000, parsed));
                    }
                }));
    }

    private renderRuntimeEnvToggle(): void {
        new Setting(this.contentEl)
            .setName('Suggest runtime environment variables')
            .setDesc([
                'Includes current process environment variable names and resolved values in template suggestions.',
                'Only enable this when you are comfortable exposing sensitive paths, tokens, or account data in the editor UI.'
            ].join(' '))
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
            placeholder: '${pluginDir}/textemplate/:',
            getValue: () => row.value,
            onInput: value => {
                row.value = value;
            },
            getTemplateContext: () => this.templateContext(),
            fadeVaultDir: true
        });
        const actions = rowEl.createDiv({ cls: 'pem-pandoc-env-row-actions' });
        actions.createEl('button', {
            text: 'X',
            attr: { 'aria-label': 'Remove variable' }
        }).onclick = () => {
            this.draft.envRows = this.draft.envRows.filter(item => item !== row);
            this.render();
        };
    }

    private renderActions(): void {
        new Setting(this.contentEl)
            .addButton(button => button
                .setButtonText('Cancel changes')
                .onClick(() => this.close()))
            .addButton(button => button
                .setButtonText('Save and close')
                .setCta()
                .onClick(async () => {
                    await this.save();
                }));
    }

    private async save(): Promise<void> {
        const env = validateEnvRows(this.draft.envRows);
        if (!env) return;
        const settings = this.plugin.settings.pandocExport;
        if (!settings) return;

        settings.suggestRuntimeEnvVariables = this.draft.suggestRuntimeEnvVariables;
        settings.preview.debounceMs = this.draft.previewDebounceMs;
        settings.env = env;
        await this.plugin.saveSettings();
        this.close();
    }

    private templateContext(): TemplateVariableContext {
        const settings = this.plugin.settings.pandocExport!;
        const system = this.dependencies.exportSystem;
        const variables = buildExampleVariables({
            app: this.plugin.app,
            manifest: this.plugin.manifest,
            settings,
            extension: settings.profiles[0]?.extension ?? '.html',
            pathDelimiter: system.pathDelimiter(),
            windowsPaths: system.platform().os === 'windows'
        });

        return buildTemplateVariableContext(variables, {
            includeRuntimeEnv: this.draft.suggestRuntimeEnvVariables,
            runtimeEnv: this.dependencies.runtimeEnv
        });
    }
}

function validateEnvRows(rows: EnvRowDraft[]): Record<string, string> | undefined {
    const env: Record<string, string> = {};
    const seen = new Set<string>();

    for (const row of rows) {
        const key = row.key.trim();
        if (!key && row.value === '') continue;
        if (!key) {
            new Notice('Environment variable rows with values need a variable name.');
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
