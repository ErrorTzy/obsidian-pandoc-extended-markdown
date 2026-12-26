import { Setting } from 'obsidian';

import { createCommandLine, createTextField, showProblems } from './controls';
import { renderPandocRows } from './PandocCommandRows';
import { refreshTemplateDisplays } from './PandocTemplateValueInput';
import { PresetModal } from './presetModal';
import { noticeErrors, PresetOptions } from './PresetOptions';
import {
    buildCommandLine,
    buildTemplateVariableContext,
    compileProfileDraft,
    PandocPresetManager,
    templateVariableNames
} from '../../../core';
import { loadPandocCatalog } from '../pandocCalls';
import { buildExampleVariables } from '../workspace/exportVariables';
import type {
    ExportProfile,
    PandocOptionCatalog,
    ProfileDraft,
    TemplateVariableContext
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

/** Edits the export presets in the settings, with example values instead of those of one note. */
export class PandocProfileEditorModal extends PresetModal {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly presets: PandocPresetManager;
    private catalog?: PandocOptionCatalog;
    private commandOptionsOpen = true;

    constructor(plugin: PandocExportPlugin, dependencies: ObsidianPandocGuiDependencies) {
        super(plugin.app);
        this.plugin = plugin;
        this.dependencies = dependencies;
        this.presets = new PandocPresetManager(plugin.settings.pandocExport.profiles);
    }

    onOpen(): void {
        this.modalEl.addClass('pem-pandoc-command-modal');
        this.contentEl.addClass('pem-pandoc-command-builder');
        this.titleEl.setText('Pandoc export command');
        this.contentEl.createEl('p', { text: 'Loading pandoc options...' });
        void loadPandocCatalog(this.plugin, this.dependencies).then(catalog => {
            this.catalog = catalog;
            this.render(catalog);
        });
    }

    onClose(): void {
        this.modalEl.removeClass('pem-pandoc-command-modal');
        this.contentEl.empty();
    }

    protected editedPresets(): PandocPresetManager {
        return this.presets;
    }

    protected async saveChanges(): Promise<boolean> {
        const { catalog, presets } = this;
        if (!catalog || !noticeErrors(presets.validateUnsaved(catalog, this.variableNames(catalog)))) return false;
        await this.writeSettings(presets.saveAll(catalog));
        return true;
    }

    /** Draws everything. After changes of single values only what depends on them is drawn anew. */
    private render(catalog: PandocOptionCatalog): void {
        const { contentEl, presets } = this;
        const draft = presets.selectedDraft();
        const render = () => this.render(catalog);
        const validate = () => presets.validateSelected(catalog, this.variableNames(catalog));
        const update = () => {
            const profile = compileProfileDraft(draft, catalog);
            const { variables } = this.templateContext(profile);
            commandLineEl.setText(buildCommandLine(profile, variables, this.dependencies.system.platform()));
            showProblems(problemsEl, validate());
            presetOptions.updateButtons();
            refreshTemplateDisplays(contentEl);
        };

        contentEl.empty();
        const commandLineEl = createCommandLine(contentEl);
        const presetOptions = new PresetOptions(contentEl, {
            presets,
            validate,
            saveSelected: () => presets.saveSelected(catalog),
            writeSettings: profiles => this.writeSettings(profiles),
            render,
            onNameChange: update,
            offersBuiltIns: true
        });
        if (draft.type === 'pandoc') {
            renderPandocRows(contentEl, draft, {
                app: this.app,
                catalog,
                desktop: this.dependencies.desktop,
                getTemplateContext: () => this.templateContext(compileProfileDraft(draft, catalog)),
                fadeVaultDir: true,
                render,
                onChange: update
            }, {
                open: this.commandOptionsOpen,
                onToggle: open => {
                    this.commandOptionsOpen = open;
                }
            });
        } else {
            this.renderCustomFields(draft, update);
        }
        const problemsEl = contentEl.createDiv();
        this.renderFooter(catalog);
        update();
    }

    private renderCustomFields(draft: ProfileDraft, onChange: () => void): void {
        const section = this.contentEl.createDiv({ cls: 'pem-pandoc-option-section' });
        section.createEl('h3', { text: 'Command Options' });
        createTextField(section, 'Output extension', draft.extension, value => {
            draft.extension = value;
            onChange();
        });

        new Setting(section)
            .setName('Command template')
            .addTextArea(text => text
                .setValue(draft.customCommandTemplate)
                .onChange(value => {
                    draft.customCommandTemplate = value;
                    onChange();
                }));
        new Setting(section).setName('Enable shell command').addToggle(toggle => toggle
            .setValue(draft.customShell)
            .onChange(value => {
                draft.customShell = value;
                onChange();
            }));
    }

    private renderFooter(catalog: PandocOptionCatalog): void {
        new Setting(this.contentEl.createDiv({ cls: 'pem-pandoc-command-footer' }))
            .addButton(button => button
                .setButtonText('Cancel changes')
                .onClick(() => this.close()))
            .addButton(button => button
                .setButtonText('Save and close')
                .setCta()
                .onClick(async () => {
                    if (!noticeErrors(this.presets.validateAll(catalog, this.variableNames(catalog)))) return;
                    await this.writeSettings(this.presets.saveAll(catalog));
                    this.closeWithoutAsking();
                }));
    }

    private writeSettings(profiles: ExportProfile[]): Promise<void> {
        this.plugin.settings.pandocExport.profiles = profiles;
        return this.plugin.saveSettings();
    }

    private variableNames(catalog: PandocOptionCatalog): string[] {
        return templateVariableNames(
            this.templateContext(compileProfileDraft(this.presets.selectedDraft(), catalog)));
    }

    private templateContext(profile: ExportProfile): TemplateVariableContext {
        const { system, runtimeEnv } = this.dependencies;
        const settings = this.plugin.settings.pandocExport;
        const variables = buildExampleVariables({
            app: this.app,
            manifest: this.plugin.manifest,
            settings,
            profile,
            system
        });

        return buildTemplateVariableContext(variables, settings.suggestRuntimeEnvVariables ? runtimeEnv : {});
    }
}
