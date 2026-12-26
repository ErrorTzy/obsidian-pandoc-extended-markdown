import type { TFile } from 'obsidian';

import { askQuestion } from './choiceModal';
import { ExportPreviewPane } from './ExportPreviewPane';
import { PresetModal } from './presetModal';
import { noticeErrors } from './noticeErrors';
import {
    dirname,
    findPandocVersion,
    listOptionEntries,
    PandocExportController,
    PandocPreviewSession,
    PandocPreviewWorkflowService,
    readNoteSource,
    selectExportProfile,
    templateVariableNames
} from '../../../core';
import { showActionNotice } from '../actionNotice';
import { ExportFooter } from '../exportDialog/exportFooter';
import { ExportStatusBar } from '../exportDialog/exportStatusBar';
import { FileTypeTiles } from '../exportDialog/fileTypeTiles';
import { OptionsColumn } from '../exportDialog/optionsColumn';
import { obsidianPandocNotices } from '../notices';
import { getPandocCallOptions, loadPandocCatalog } from '../pandocCalls';
import { PandocExportManager } from '../PandocExportManager';
import { PresetEditorModal } from '../presetEditor/presetEditorModal';
import { ObsidianPandocPreviewRendererPort } from '../renderers/rendererPort';
import { solveCitations } from '../solveCitations';
import { createTemplateContext, getDefaultOutputFolder, getFullPath, getVaultDir } from '../workspace/exportVariables';
import { findWebOdfScript } from '../workspace/odtPreviewAddon';
import type {
    PandocExportSettings,
    PandocNoticePort,
    PandocOptionCatalog,
    PandocPresetManager,
    TemplateVariableContext
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { ExportDialog, ExportDialogPart } from '../exportDialog/dialog';
import type { PandocExportPlugin } from '../exportPlugin';

const UNSAVED_NOTICE_DURATION_MS = 20_000;

/** Exports one note: the type of the file, its options with a preview, and where it is saved. */
export class PandocExportModal extends PresetModal {
    private readonly plugin: PandocExportPlugin;
    private readonly currentFile: TFile;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly manager: PandocExportManager;
    private readonly presetId?: string;
    private readonly disposers: Array<() => void> = [];
    private source?: string;
    private catalog?: PandocOptionCatalog;
    private controller?: PandocExportController;
    private isClosed = false;
    private pandocVersion?: string;
    private column?: OptionsColumn;
    private parts: ExportDialogPart[] = [];
    /** What the variables are now. To find it out takes too long for each option of a list. */
    private templateContext?: TemplateVariableContext;

    constructor(
        plugin: PandocExportPlugin,
        currentFile: TFile,
        dependencies: ObsidianPandocGuiDependencies,
        /** The preset to start with, instead of the last one. */
        presetId?: string
    ) {
        super(plugin.app);
        this.presetId = presetId;
        this.plugin = plugin;
        this.currentFile = currentFile;
        this.dependencies = dependencies;
        this.manager = new PandocExportManager(plugin, dependencies);
    }

    onOpen(): void {
        this.modalEl.addClass('pem-export-modal');
        this.titleEl.setText(`Export “${this.currentFile.basename}”`);
        this.contentEl.createEl('p', { cls: 'pem-export-loading', text: 'Loading the options of Pandoc…' });
        void Promise.all([
            loadPandocCatalog(this.plugin, this.dependencies),
            readNoteSource(this.dependencies.system, getFullPath(this.app, this.currentFile.path)),
            findPandocVersion(this.dependencies.system, getPandocCallOptions(this.plugin, this.dependencies))
        ]).then(([catalog, source, version]) => {
            this.source = source;
            this.pandocVersion = version;
            if (!this.isClosed) this.renderContent(catalog);
        });
    }

    onClose(): void {
        this.isClosed = true;
        this.disposers.forEach(dispose => dispose());
        this.modalEl.removeClass('pem-export-modal');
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
                'You can bring back its built-in version with “Manage presets” in the settings.' :
                'This cannot be undone.'),
            choices: [
                { value: true, text: 'Delete', kind: 'mod-warning' },
                { value: false, text: 'Cancel' }
            ]
        });

        return answer === true;
    }

    private renderContent(catalog: PandocOptionCatalog): void {
        const { contentEl } = this;
        contentEl.empty();
        const tilesEl = contentEl.createDiv();
        const layout = contentEl.createDiv({ cls: 'pem-export-layout' });
        const optionsEl = layout.createDiv({ cls: 'pem-export-options-side' });
        const pane = new ExportPreviewPane(layout, {
            refresh: () => controller.refreshPreview(),
            stop: () => void controller.stopPreview(),
            solve: action => dialog.solve(action),
            debounceMs: () => this.settings.preview.debounceMs,
            hide: () => showPreview(false)
        });
        const showPreview = (isShown: boolean) => {
            layout.classList.toggle('hides-preview', !isShown);
            pane.setHidden(!isShown);
        };
        const status = new ExportStatusBar(contentEl, obsidianPandocNotices, isRunning => footer.setRunning(isRunning));
        const controller = this.createController(catalog, pane, status, () => dialog.render());
        const dialog = this.createDialog(catalog, controller, pane);
        const column = new OptionsColumn(optionsEl, dialog, {
            onViewChange: () => {
                layout.classList.toggle('shows-all', column.showsAll());
                if (!column.showsAll()) showPreview(true);
            },
            showPreview: () => showPreview(true)
        });
        const tiles = new FileTypeTiles(tilesEl, controller, () => {
            status.clear();
            dialog.render(0);
        });
        const footer = this.createFooter(controller);
        this.catalog = catalog;
        this.controller = controller;
        this.column = column;
        this.parts = [tiles, footer];
        this.disposers.push(() => status.dispose());

        dialog.render(0);
    }

    /** What the parts of the dialog can see and do. */
    private createDialog(
        catalog: PandocOptionCatalog,
        controller: PandocExportController,
        pane: ExportPreviewPane
    ): ExportDialog {
        const { desktop, fontLibrary } = this.dependencies;
        const dialog: ExportDialog = {
            kind: 'export',
            app: this.app,
            catalog,
            controller,
            desktop,
            fontLibrary,
            citationFiles: this.manager.citationFiles,
            entries: listOptionEntries(catalog),
            pandocVersion: this.pandocVersion,
            getTemplateContext: () => this.templateContext ??= controller.templateContext(),
            render: previewDelayMs => {
                if (this.isClosed) return;
                this.templateContext = undefined;
                this.column?.render();
                this.updateParts();
                pane.refreshAfter(previewDelayMs);
            },
            onChange: () => {
                this.templateContext = undefined;
                this.column?.update();
                this.updateParts();
                pane.refreshAfter();
            },
            getAfterExport: () => this.settings.afterExport,
            setAfterExport: value => {
                this.settings.afterExport = value;
                void this.plugin.saveSettings();
            },
            writePresets: profiles => {
                this.settings.profiles = profiles;
                return this.plugin.saveSettings();
            },
            solve: action => void controller.solveProblem(action).then(isSolved => {
                if (isSolved) dialog.render(0);
            }),
            chooseFont: (script, family) => void this.manager.chooseFont(script, family).then(() => {
                this.updateParts();
                pane.refreshAfter(0);
            }),
            confirmDeletion: () => this.confirmDeletion(controller),
            managePresets: () => this.managePresets(),
            showOption: id => this.column?.showOption(id)
        };
        return dialog;
    }

    /** Brings everything outside of the options up to date, and then what depends on the plan for a PDF. */
    private updateParts(): void {
        const { controller } = this;
        this.parts.forEach(part => part.update());
        void controller?.updatePdfPlan().then(isCurrent => {
            if (isCurrent && !this.isClosed) this.column?.showPlans(controller.pdfPlan(), controller.citationPlan());
        });
    }

    private createFooter(controller: PandocExportController): ExportFooter {
        return new ExportFooter(this.contentEl, {
            controller,
            desktop: this.dependencies.desktop,
            noteFolder: dirname(getFullPath(this.app, this.currentFile.path)),
            vaultFolder: getVaultDir(this.app),
            // The preview does not depend on the name of the file.
            onChange: () => {
                this.templateContext = undefined;
                this.column?.update();
            },
            onCancel: () => {
                controller.cancelExport();
                this.close();
            },
            onExport: () => void controller.export().then(result => {
                if (result.ok) this.closeAfterExport();
            })
        });
    }

    /** The editor has its own copy of the presets, so that only one can be open. It leads back to the export. */
    private managePresets(): void {
        const { currentFile, dependencies, plugin } = this;
        const presetId = this.controller?.presets.selectedDraft().id;
        this.closeThen(() => new PresetEditorModal(plugin, dependencies, {
            presetId,
            onClosed: lastId => new PandocExportModal(plugin, currentFile, dependencies, lastId).open()
        }).open());
    }

    private createController(
        catalog: PandocOptionCatalog,
        pane: ExportPreviewPane,
        notices: PandocNoticePort,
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
            initialProfileId: this.settings.profiles.some(({ id }) => id === this.presetId) ?
                this.presetId :
                selectExportProfile(this.settings)?.id,
            lastProfileIds: this.settings.lastProfileIds,
            catalog,
            currentFile: this.currentFile,
            source: this.source,
            outputFolder: getDefaultOutputFolder(this.app, this.settings, this.currentFile.path),
            platform: system.platform(),
            notices,
            createTemplateContext: outputPath =>
                createTemplateContext(this.plugin, this.dependencies, this.currentFile, outputPath),
            renderPreview: request => previews.refresh(request),
            stopPreview,
            runExport: (request, signal) => this.manager.exportFile(request, signal),
            planPdf: (request, source) => this.manager.planPdf(request, source),
            planCitations: (request, source) => this.manager.planCitations(request, source),
            planFormat: (request, source) => this.manager.planFormat(request, source),
            solveCitations: async (action, plan) => {
                if (action === 'choose-style' && !this.isClosed && this.column?.openStyles()) return undefined;
                return solveCitations(this.plugin, this.manager.citationFiles, action, plan);
            },
            solveProblem: async action => {
                if (action !== 'choose-font') return this.manager.solveProblem(action);
                // After an export which only lacks some characters, the dialog is closed.
                if (this.isClosed) return this.manager.askForFont(controller.request());
                this.column?.openFonts();
                return false;
            },
            onPresetChange,
            onSolvedExport: () => this.closeAfterExport()
        });
        return controller;
    }

    private get settings(): PandocExportSettings {
        return this.plugin.settings.pandocExport;
    }
}
