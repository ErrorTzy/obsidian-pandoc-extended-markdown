import { createButton } from '../modals/controls';
import { noticeErrors } from '../modals/noticeErrors';
import { PresetModal, SAVE_FAILURE } from '../modals/presetModal';
import {
    listOptionEntries,
    PandocExportController,
    selectExportProfile,
    templateVariableNames
} from '../../../core';
import { OptionsColumn } from '../exportDialog/optionsColumn';
import { obsidianPandocNotices, showFailure } from '../notices';
import { loadPandocCatalog } from '../pandocCalls';
import { CitationFiles } from '../workspace/citationFiles';
import { createTemplateContext, EXAMPLE_FILE, getDefaultOutputFolder } from '../workspace/exportVariables';
import { PresetHead } from './presetHead';
import { PresetList } from './presetList';
import type {
    PandocCurrentFile,
    PandocExportSettings,
    PandocOptionCatalog,
    PandocPresetManager,
    TemplateVariableContext
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { ExportDialogPart, PresetEditorDialog } from '../exportDialog/dialog';
import type { PandocExportPlugin } from '../exportPlugin';

export interface PresetEditorOptions {
    /** The preset to start with, instead of that of the last export. */
    presetId?: string;
    /** Is called with the preset which was selected last. */
    onClosed?: (presetId?: string) => void;
}

/** Edits all presets with the same options as the export dialog. Everything waits for “Save”. */
export class PresetEditorModal extends PresetModal {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    private readonly options: PresetEditorOptions;
    /** The example for the variables is the note which is open, if there is one. */
    private readonly exampleFile: PandocCurrentFile;
    private catalog?: PandocOptionCatalog;
    private controller?: PandocExportController;
    /** As in the export dialog: forget it before a part is updated after the draft has changed. */
    private templateContext?: TemplateVariableContext;
    private isClosed = false;

    constructor(plugin: PandocExportPlugin, dependencies: ObsidianPandocGuiDependencies, options: PresetEditorOptions = {}) {
        super(plugin.app);
        this.plugin = plugin;
        this.dependencies = dependencies;
        this.options = options;
        this.exampleFile = plugin.app.workspace.getActiveFile() ?? EXAMPLE_FILE;
    }

    onOpen(): void {
        this.modalEl.addClass('pem-export-modal', 'pem-preset-editor');
        this.titleEl.setText('Export presets');
        this.contentEl.createEl('p', { cls: 'pem-export-loading', text: 'Loading the options of Pandoc…' });
        showFailure(loadPandocCatalog(this.plugin, this.dependencies).then(({ catalog, pandocVersion }) => {
            if (!this.isClosed) this.renderContent(catalog, pandocVersion);
        }), 'The presets could not be opened');
    }

    onClose(): void {
        this.isClosed = true;
        this.modalEl.removeClass('pem-export-modal', 'pem-preset-editor');
        this.contentEl.empty();
    }

    protected afterClose(): void {
        this.options.onClosed?.(this.controller?.presets.selectedDraft().id);
    }

    protected editedPresets(): PandocPresetManager | undefined {
        return this.controller?.presets;
    }

    protected async saveChanges(): Promise<boolean> {
        const { catalog, controller } = this;
        if (!catalog || !controller) return false;
        const { presets } = controller;
        const names = templateVariableNames(controller.templateContext());
        if (!noticeErrors(presets.validateUnsaved(catalog, names))) return false;
        this.settings.profiles = presets.saveAll(catalog);
        await this.plugin.saveSettings();
        return true;
    }

    private renderContent(catalog: PandocOptionCatalog, pandocVersion: string | undefined): void {
        const { contentEl } = this;
        const controller = this.createController(catalog);
        this.catalog = catalog;
        this.controller = controller;
        contentEl.empty();
        const layout = contentEl.createDiv({ cls: 'pem-preset-layout' });
        const parts: ExportDialogPart[] = [];
        const update = () => {
            this.forgetTemplateContext();
            parts.forEach(part => part.update());
        };
        const render = (isNew = false) => {
            this.forgetTemplateContext();
            column.render();
            parts.forEach(part => part.update());
            if (isNew) head.selectName();
        };
        const list = new PresetList(layout, { controller, onSelect: render });
        const side = layout.createDiv({ cls: 'pem-preset-side' });
        const head = new PresetHead(side, { controller, render, onChange: update, onDelete: () => list.deleteSelected() });
        const dialog: PresetEditorDialog = {
            kind: 'presets',
            noteName: this.exampleFile.basename,
            app: this.app,
            catalog,
            controller,
            desktop: this.dependencies.desktop,
            citationFiles: new CitationFiles(this.plugin, this.dependencies),
            entries: listOptionEntries(catalog),
            pandocVersion,
            getTemplateContext: () => this.templateContext ??= controller.templateContext(),
            render: () => render(),
            onChange: update,
            showOption: id => column.showOption(id)
        };
        const column = new OptionsColumn(side, dialog);
        parts.push(list, head, column, this.createFooter(controller.presets));
        render();
    }

    private forgetTemplateContext(): void {
        this.templateContext = undefined;
    }

    private createFooter(presets: PandocPresetManager): ExportDialogPart {
        const footer = this.contentEl.createDiv({ cls: 'pem-export-footer' });
        const row = footer.createDiv({ cls: 'pem-export-footer-row' });
        const statusEl = row.createDiv({ cls: 'pem-preset-status', attr: { role: 'status' } });
        createButton(row, 'Cancel', () => this.close());
        const saveButton = createButton(row, 'Save', () => {
            showFailure(this.saveChanges().then(isSaved => {
                if (isSaved) this.closeWithoutAsking();
            }), SAVE_FAILURE);
            // While the file is written there is nothing left to save, so that a second click does nothing.
            update();
        });
        saveButton.addClass('mod-cta');
        const update = () => {
            statusEl.setText(describeChanges(presets));
            saveButton.disabled = presets.unsavedNames().length === 0;
        };
        return { update };
    }

    /** The export dialog has the same controller. Here nothing is exported, and there is no note to plan for. */
    private createController(catalog: PandocOptionCatalog): PandocExportController {
        const { dependencies, exampleFile, plugin, settings } = this;
        const { presetId } = this.options;
        const isNothing = async () => ({ ok: false });
        return new PandocExportController({
            profiles: settings.profiles,
            initialProfileId: settings.profiles.some(({ id }) => id === presetId) ? presetId : selectExportProfile(settings)?.id,
            catalog,
            currentFile: exampleFile,
            outputFolder: getDefaultOutputFolder(this.app, settings, exampleFile.path, dependencies.runtimeEnv),
            platform: dependencies.system.platform(),
            notices: obsidianPandocNotices,
            createTemplateContext: outputPath => createTemplateContext(plugin, dependencies, exampleFile, outputPath),
            renderPreview: async () => ({ status: 'unavailable' }),
            stopPreview: async () => undefined,
            runExport: isNothing
        });
    }

    private get settings(): PandocExportSettings {
        return this.plugin.settings.pandocExport;
    }
}

function describeChanges(presets: PandocPresetManager): string {
    const deleted = presets.deletedDrafts().length;
    const changed = presets.unsavedNames().length - deleted;
    const count = (number: number) => number === 1 ? '1 preset' : `${number} presets`;
    return [
        changed > 0 ? `${count(changed)} not saved` : '',
        deleted > 0 ? `${count(deleted)} will be deleted` : ''
    ].filter(Boolean).join(', ');
}
