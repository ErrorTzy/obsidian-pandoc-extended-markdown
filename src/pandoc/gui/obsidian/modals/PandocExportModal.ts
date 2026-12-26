import { Modal, Notice, Setting } from 'obsidian';
import type { TFile } from 'obsidian';

import { createCommandLine, showProblems } from './controls';
import { ExportPreviewPane } from './ExportPreviewPane';
import { renderPandocRows } from './PandocCommandRows';
import { refreshTemplateDisplays } from './PandocTemplateValueInput';
import { PresetOptions } from './PresetOptions';
import {
    buildTemplateVariableContext,
    PandocExportController,
    PandocPreviewSession,
    PandocPreviewWorkflowService,
    readNoteSource,
    selectExportProfile
} from '../../../core';
import { obsidianPandocNotices } from '../notices';
import { loadPandocCatalog } from '../pandocCalls';
import { PandocExportManager } from '../PandocExportManager';
import { ObsidianPandocPreviewRendererPort } from '../renderers/rendererPort';
import { buildFileVariables, getDefaultOutputFolder, getFullPath } from '../workspace/exportVariables';
import { findWebOdfScript } from '../workspace/odtPreviewAddon';
import type {
    PandocExportSettings,
    PandocOptionCatalog,
    TemplateVariableContext
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

const OUTPUT_ACTIONS = [
    { key: 'showOverwriteConfirmation', name: 'Confirm before replacing files' },
    { key: 'openOutputFile', name: 'Open output file after export' },
    { key: 'revealOutputFile', name: 'Reveal output file after export' }
] as const;

/** Exports one note: a preview on the left, and the options of the command on the right. */
export class PandocExportModal extends Modal {
    private readonly plugin: PandocExportPlugin;
    private readonly currentFile: TFile;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly manager: PandocExportManager;
    private readonly disposers: Array<() => void> = [];
    private source?: string;
    private isClosed = false;
    private commandOptionsOpen = false;

    constructor(
        plugin: PandocExportPlugin,
        currentFile: TFile,
        dependencies: ObsidianPandocGuiDependencies
    ) {
        super(plugin.app);
        this.plugin = plugin;
        this.currentFile = currentFile;
        this.dependencies = dependencies;
        this.manager = new PandocExportManager(plugin, dependencies);
    }

    onOpen(): void {
        if (!this.plugin.settings.pandocExport.enabled) {
            new Notice('Pandoc export is disabled.');
            this.close();
            return;
        }

        this.modalEl.addClass('pem-pandoc-export-preview-modal');
        this.titleEl.setText('Export with pandoc');
        this.contentEl.createEl('p', { text: 'Loading pandoc options...' });
        void Promise.all([
            loadPandocCatalog(this.plugin, this.dependencies),
            readNoteSource(this.dependencies.system, getFullPath(this.app, this.currentFile.path))
        ]).then(([catalog, source]) => {
            this.source = source;
            if (!this.isClosed) this.renderContent(catalog);
        });
    }

    onClose(): void {
        this.isClosed = true;
        this.disposers.forEach(dispose => dispose());
        this.modalEl.removeClass('pem-pandoc-export-preview-modal');
        this.contentEl.empty();
    }

    private renderContent(catalog: PandocOptionCatalog): void {
        this.contentEl.empty();
        const layout = this.contentEl.createDiv({ cls: 'pem-pandoc-export-preview-layout' });
        const pane = new ExportPreviewPane(layout, {
            refresh: () => controller.refreshPreview(),
            stop: () => void controller.stopPreview(),
            debounceMs: () => this.settings.preview.debounceMs
        });
        const controller = this.createController(catalog, pane);
        const builder = layout.createDiv({ cls: 'pem-pandoc-command-builder pem-pandoc-export-builder' });

        this.renderOptions(builder, catalog, controller, pane);
        this.renderFooter(controller);
        pane.refreshAfter(0);
    }

    private createController(catalog: PandocOptionCatalog, pane: ExportPreviewPane): PandocExportController {
        const { system } = this.dependencies;
        const renderer = new ObsidianPandocPreviewRendererPort(pane, system);
        const previews = new PandocPreviewWorkflowService({
            exportManager: this.manager,
            webOdfPath: findWebOdfScript(this.settings.preview.odtAddon),
            renderer,
            session: new PandocPreviewSession(system)
        });
        const stopPreview = () => {
            pane.cancelRefresh();
            return previews.cleanup();
        };
        this.disposers.push(() => {
            pane.dispose();
            renderer.dispose();
            void stopPreview();
        });

        return new PandocExportController({
            profiles: this.settings.profiles,
            initialProfileId: selectExportProfile(this.settings)?.id,
            catalog,
            currentFile: this.currentFile,
            source: this.source,
            outputFolder: getDefaultOutputFolder(this.app, this.settings, this.currentFile.path),
            platform: system.platform(),
            notices: obsidianPandocNotices,
            createTemplateContext: outputPath => this.createTemplateContext(outputPath),
            renderPreview: request => previews.refresh(request),
            stopPreview,
            runExport: (request, signal) => this.manager.exportFile(request, signal)
        });
    }

    /** Fills `builder`. After changes of single values only what depends on them is drawn anew. */
    private renderOptions(
        builder: HTMLElement,
        catalog: PandocOptionCatalog,
        controller: PandocExportController,
        pane: ExportPreviewPane
    ): void {
        const { presets } = controller;
        const render = (previewDelayMs?: number) => {
            this.renderOptions(builder, catalog, controller, pane);
            pane.refreshAfter(previewDelayMs);
        };
        const update = () => {
            commandLineEl.setText(controller.commandLine());
            showProblems(problemsEl, controller.validationIssues());
            presetOptions.updateButtons();
            refreshTemplateDisplays(builder);
        };
        const onChange = () => {
            update();
            pane.refreshAfter();
        };

        builder.empty();
        const commandLineEl = createCommandLine(builder);
        this.renderOutputActions(builder);
        const presetOptions = new PresetOptions(builder, {
            presets,
            validate: () => controller.validationIssues(),
            saveSelected: () => presets.saveSelected(catalog),
            saveDeletions: () => presets.saveDeletions(catalog),
            writeSettings: profiles => {
                this.settings.profiles = profiles;
                return this.plugin.saveSettings();
            },
            render: () => render(0),
            onNameChange: onChange
        });
        if (presets.selectedDraft().type === 'pandoc') {
            renderPandocRows(builder, presets.selectedDraft(), {
                app: this.app,
                catalog,
                desktop: this.dependencies.desktop,
                getTemplateContext: () => controller.templateContext(),
                render: () => render(),
                onChange
            }, {
                open: this.commandOptionsOpen,
                onToggle: open => {
                    this.commandOptionsOpen = open;
                }
            });
        }
        const problemsEl = builder.createDiv();
        update();
    }

    private renderOutputActions(container: HTMLElement): void {
        const section = container.createDiv({ cls: 'pem-pandoc-preset-section' });
        // eslint-disable-next-line obsidianmd/ui/sentence-case
        section.createEl('h3', { text: 'Output Actions' });

        for (const { key, name } of OUTPUT_ACTIONS) {
            new Setting(section).setName(name).addToggle(toggle => toggle
                .setValue(this.settings[key])
                .onChange(value => {
                    this.settings[key] = value;
                    void this.plugin.saveSettings();
                }));
        }
    }

    private renderFooter(controller: PandocExportController): void {
        new Setting(this.contentEl.createDiv({ cls: 'pem-pandoc-command-footer' }))
            .addButton(button => button
                .setButtonText('Cancel')
                .onClick(() => {
                    controller.cancelExport();
                    this.close();
                }))
            .addButton(button => button
                .setButtonText('Export')
                .setCta()
                .onClick(async () => {
                    const result = await controller.export();
                    if (result.ok) this.close();
                }));
    }

    private createTemplateContext(outputPath: string): TemplateVariableContext {
        const { system, runtimeEnv } = this.dependencies;
        return buildTemplateVariableContext(
            buildFileVariables(this.plugin, this.currentFile, outputPath, system.pathDelimiter()),
            this.settings.suggestRuntimeEnvVariables ? runtimeEnv : {}
        );
    }

    private get settings(): PandocExportSettings {
        return this.plugin.settings.pandocExport;
    }
}
