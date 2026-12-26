import { Setting } from 'obsidian';
import type { TFile } from 'obsidian';

import { askQuestion } from './choiceModal';
import { createCommandLine, showProblems } from './controls';
import { ExportPreviewPane } from './ExportPreviewPane';
import { renderPandocRows } from './PandocCommandRows';
import { refreshTemplateDisplays } from './PandocTemplateValueInput';
import { PdfFontOptions } from './PdfFontOptions';
import { PresetModal } from './presetModal';
import { noticeErrors, PresetOptions } from './PresetOptions';
import {
    buildTemplateVariableContext,
    PandocExportController,
    PandocPreviewSession,
    PandocPreviewWorkflowService,
    readNoteSource,
    selectExportProfile,
    templateVariableNames
} from '../../../core';
import { showActionNotice } from '../actionNotice';
import { obsidianPandocNotices } from '../notices';
import { loadPandocCatalog } from '../pandocCalls';
import { PandocExportManager } from '../PandocExportManager';
import { ObsidianPandocPreviewRendererPort } from '../renderers/rendererPort';
import { buildFileVariables, getDefaultOutputFolder, getFullPath } from '../workspace/exportVariables';
import { findWebOdfScript } from '../workspace/odtPreviewAddon';
import type {
    PandocExportSettings,
    PandocOptionCatalog,
    PandocPresetManager,
    TemplateVariableContext
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

const OUTPUT_ACTIONS = [
    { key: 'showOverwriteConfirmation', name: 'Confirm before replacing files' },
    { key: 'openOutputFile', name: 'Open output file after export' },
    { key: 'revealOutputFile', name: 'Reveal output file after export' }
] as const;

const UNSAVED_NOTICE_DURATION_MS = 20_000;

/** Exports one note: a preview on the left, and the options of the command on the right. */
export class PandocExportModal extends PresetModal {
    private readonly plugin: PandocExportPlugin;
    private readonly currentFile: TFile;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly manager: PandocExportManager;
    private readonly disposers: Array<() => void> = [];
    private source?: string;
    private catalog?: PandocOptionCatalog;
    private controller?: PandocExportController;
    private isClosed = false;
    private commandOptionsOpen = false;
    private fontOptions?: PdfFontOptions;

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

    protected editedPresets(): PandocPresetManager | undefined {
        return this.controller?.presets;
    }

    protected async saveChanges(): Promise<boolean> {
        if (!this.canSaveChanges(true)) return false;
        await this.writeUnsavedPresets();
        return true;
    }

    private canSaveChanges(tellsWhyNot = false): boolean {
        const { catalog, controller } = this;
        if (!catalog || !controller) return false;
        const issues = controller.presets.validateUnsaved(catalog, templateVariableNames(controller.templateContext()));
        return tellsWhyNot ? noticeErrors(issues) : !issues.some(({ severity }) => severity === 'error');
    }

    private writeUnsavedPresets(): Promise<void> {
        const { profiles } = this.settings;
        this.settings.profiles = this.controller!.presets.saveUnsavedInto(profiles, this.catalog!);
        return this.plugin.saveSettings();
    }

    /** The user is done, so that changes for this one export only get a message instead of a question. */
    private closeAfterExport(): void {
        if (this.isClosed) return;
        const names = this.editedPresets()?.unsavedNames() ?? [];
        if (names.length > 0 && !this.canSaveChanges()) {
            this.close();
            return;
        }

        this.closeWithoutAsking();
        if (names.length === 0 || !this.isClosed) return;
        showActionNotice(
            `Your changes of ${names.map(name => `“${name}”`).join(', ')} were only used for this export.`,
            names.length > 1 ? 'Save to presets' : 'Save to preset',
            () => void this.writeUnsavedPresets(),
            UNSAVED_NOTICE_DURATION_MS
        );
    }

    private async confirmDeletion({ presets }: PandocExportController): Promise<boolean> {
        const answer = await askQuestion(this.app, {
            title: 'Delete preset?',
            text: `The preset “${presets.selectedDraft().name}” will be deleted. ` + (presets.selectedIsBuiltIn() ?
                'You can bring back its built-in version with “Edit pandoc export” in the settings.' :
                'This cannot be undone.'),
            choices: [
                { value: true, text: 'Delete', kind: 'mod-warning' },
                { value: false, text: 'Cancel' }
            ]
        });

        return answer === true;
    }

    private renderContent(catalog: PandocOptionCatalog): void {
        this.contentEl.empty();
        const layout = this.contentEl.createDiv({ cls: 'pem-pandoc-export-preview-layout' });
        const pane = new ExportPreviewPane(layout, {
            refresh: () => controller.refreshPreview(),
            stop: () => void controller.stopPreview(),
            solve: action => void controller.solveProblem(action).then(isSolved => {
                if (!isSolved || this.isClosed) return;
                renderOptions();
                pane.refreshAfter(0);
            }),
            debounceMs: () => this.settings.preview.debounceMs
        });
        const renderOptions = () => {
            if (!this.isClosed) this.renderOptions(builder, catalog, controller, pane);
        };
        const controller = this.createController(catalog, pane, renderOptions);
        this.catalog = catalog;
        this.controller = controller;
        const builder = layout.createDiv({ cls: 'pem-pandoc-command-builder pem-pandoc-export-builder' });

        renderOptions();
        this.renderFooter(controller);
        pane.refreshAfter(0);
    }

    private createController(
        catalog: PandocOptionCatalog,
        pane: ExportPreviewPane,
        onPresetChange: () => void
    ): PandocExportController {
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

        const controller: PandocExportController = new PandocExportController({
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
            runExport: (request, signal) => this.manager.exportFile(request, signal),
            planPdf: (request, source) => this.manager.planPdf(request, source),
            solveProblem: async action => {
                if (action !== 'choose-font') return this.manager.solveProblem(action);
                // After an export which only lacks some characters, the dialog is closed.
                if (this.isClosed) return this.manager.askForFont(controller.request());
                this.fontOptions?.open();
                return false;
            },
            onPresetChange,
            onSolvedExport: () => this.closeAfterExport()
        });
        return controller;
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
            void controller.updatePdfPlan().then(isCurrent => {
                if (!isCurrent || this.isClosed) return;
                commandLineEl.setText(controller.commandLine());
                fontOptions.show(controller.pdfPlan());
            });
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
            confirmDeletion: () => this.confirmDeletion(controller),
            writeSettings: profiles => {
                this.settings.profiles = profiles;
                return this.plugin.saveSettings();
            },
            render: () => render(0),
            onNameChange: onChange
        });
        const fontOptions = new PdfFontOptions(builder, {
            library: this.dependencies.fontLibrary,
            onChoose: (script, family) => void this.manager.chooseFont(script, family).then(() => {
                update();
                pane.refreshAfter(0);
            })
        });
        this.fontOptions = fontOptions;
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
                    if (result.ok) this.closeAfterExport();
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
