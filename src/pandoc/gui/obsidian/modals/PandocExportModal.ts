import type { TFile } from 'obsidian';

import { askQuestion } from './choiceModal';
import { ExportPreviewPane } from './ExportPreviewPane';
import { PresetModal, SAVE_FAILURE } from './presetModal';
import { noticeErrors } from './noticeErrors';
import { windowOf } from './ownWindow';
import {
    dirname,
    listKeptFiles,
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
import { obsidianPandocNotices, showFailure } from '../notices';
import { loadPandocCatalog } from '../pandocCalls';
import { PandocExportManager } from '../PandocExportManager';
import { PresetEditorModal } from '../presetEditor/presetEditorModal';
import { ObsidianPandocPreviewRendererPort } from '../renderers/rendererPort';
import { solveCitations } from '../solveCitations';
import { createTemplateContext, getDefaultOutputFolder, getFullPath, getVaultDir } from '../workspace/exportVariables';
import type {
    PandocExportSettings,
    PandocNoticePort,
    PandocOptionCatalog,
    PandocPresetManager,
    TemplateVariableContext,
    ValidationIssue
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { ExportDialog, ExportDialogPart } from '../exportDialog/dialog';
import type { PandocExportPlugin } from '../exportPlugin';

const UNSAVED_NOTICE_DURATION_MS = 20_000;
/** The plans read the note and look for programs, which is too much for each key of a value which is typed. */
const PLAN_DELAY_MS = 150;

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
    /** Where the dialog says what has failed: its status bar once it is drawn. */
    private showError = (message: string): void => obsidianPandocNotices.showError(message);
    private planTimer?: number;
    /**
     * What the variables are now. To find it out takes too long for each option of a list. Forget it before
     * a part is updated after the draft or the target of the export has changed, or the part shows old paths.
     */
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
        const loading = Promise.all([
            loadPandocCatalog(this.plugin, this.dependencies),
            readNoteSource(this.dependencies.system, getFullPath(this.app, this.currentFile.path))
        ]).then(([{ catalog, pandocVersion }, source]) => {
            this.source = source;
            this.pandocVersion = pandocVersion;
            if (!this.isClosed) this.renderContent(catalog);
        });
        showFailure(loading, 'The export dialog could not be opened', message => {
            if (this.isClosed) return;
            this.contentEl.empty();
            this.contentEl.createEl('p', { cls: 'pem-export-loading', text: message });
        });
    }

    onClose(): void {
        this.isClosed = true;
        windowOf(this.contentEl).clearTimeout(this.planTimer);
        this.disposers.forEach(dispose => dispose());
        this.modalEl.removeClass('pem-export-modal');
        this.contentEl.empty();
    }

    protected editedPresets(): PandocPresetManager | undefined {
        return this.controller?.presets;
    }

    protected async saveChanges(): Promise<boolean> {
        if (!noticeErrors(this.unsavedIssues())) return false;
        await this.writeUnsavedPresets();
        return true;
    }

    private canSaveChanges(): boolean {
        return this.controller !== undefined && !this.unsavedIssues().some(({ severity }) => severity === 'error');
    }

    /** What is wrong with the presets which have changes. */
    private unsavedIssues(): ValidationIssue[] {
        const { catalog, controller } = this;
        if (!catalog || !controller) return [];
        return controller.presets.validateUnsaved(catalog, templateVariableNames(controller.templateContext()));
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
        this.offerUntilNextDialog(showActionNotice(
            `Your changes of ${names.map(name => `“${name}”`).join(', ')} were only used for this export.`,
            names.length > 1 ? 'Save to presets' : 'Save to preset',
            () => showFailure(this.writeUnsavedPresets(), SAVE_FAILURE),
            UNSAVED_NOTICE_DURATION_MS
        ));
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
        this.showError = message => status.showError(message);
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
                this.forgetTemplateContext();
                this.column?.render();
                this.updateParts();
                pane.refreshAfter(previewDelayMs);
            },
            onChange: () => {
                this.forgetTemplateContext();
                this.column?.update();
                this.updateParts(PLAN_DELAY_MS);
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
            solve: action => showFailure(controller.solveProblem(action).then(isSolved => {
                if (isSolved) dialog.render(0);
            }), 'The problem could not be solved', this.showError),
            chooseFont: (script, family) => showFailure(this.manager.chooseFont(script, family).then(() => {
                this.updateParts();
                pane.refreshAfter(0);
            }), 'The font could not be set', this.showError),
            confirmDeletion: () => this.confirmDeletion(controller),
            managePresets: () => this.managePresets(),
            showOption: id => this.column?.showOption(id)
        };
        return dialog;
    }

    private forgetTemplateContext(): void {
        this.templateContext = undefined;
    }

    /**
     * Brings everything outside of the options up to date, and then what depends on the plans. With a delay,
     * the plans wait until nothing has changed for that long.
     */
    private updateParts(planDelayMs = 0): void {
        const ownWindow = windowOf(this.contentEl);
        this.parts.forEach(part => part.update());
        ownWindow.clearTimeout(this.planTimer);
        if (planDelayMs > 0) this.planTimer = ownWindow.setTimeout(() => this.updatePlans(), planDelayMs);
        else this.updatePlans();
    }

    /** The controller drops the result of an older call, so that the newest one is shown whichever comes last. */
    private updatePlans(): void {
        const { controller } = this;
        if (!controller) return;
        showFailure(controller.updatePlans().then(isCurrent => {
            if (isCurrent && !this.isClosed) this.column?.showPlans(controller.pdfPlan(), controller.citationPlan());
        }), 'The note could not be checked for what its export needs', this.showError);
    }

    private createFooter(controller: PandocExportController): ExportFooter {
        return new ExportFooter(this.contentEl, {
            controller,
            desktop: this.dependencies.desktop,
            noteFolder: dirname(getFullPath(this.app, this.currentFile.path)),
            vaultFolder: getVaultDir(this.app),
            // The preview does not depend on the name of the file.
            onChange: () => {
                this.forgetTemplateContext();
                this.column?.update();
            },
            onCancel: () => {
                controller.cancelExport();
                this.close();
            },
            onExport: () => showFailure(controller.export().then(result => {
                if (result.ok) this.closeAfterExport();
            }), 'The export failed', this.showError)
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
            outputFolder: getDefaultOutputFolder(this.app, this.settings, this.currentFile.path, this.dependencies.runtimeEnv),
            platform: system.platform(),
            keptFiles: listKeptFiles(this.settings),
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
