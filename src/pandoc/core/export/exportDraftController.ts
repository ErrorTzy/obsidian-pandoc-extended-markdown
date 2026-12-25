import {
    buildProfileDraftPreview
} from '../preview';
import type {
    PandocCommandPreviewPlatform
} from '../preview';
import {
    compileProfileDraft
} from '../profileDraft';
import {
    PandocPresetManager
} from '../presetManager';
import type {
    CommandPreview,
    PandocOptionCatalog,
    ProfileDraft,
    ValidationIssue
} from '../types';
import {
    validateProfileDraft
} from '../validation';
import {
    resolveProfileOutputPath
} from '../args/profileArgs';
import type {
    ExportProfile,
    ExportVariables,
    PandocExportRequest
} from './types';

export interface PandocExportDraftControllerConfig {
    profiles: ExportProfile[];
    catalog: PandocOptionCatalog;
    currentFileBaseName: string;
    initialProfileId?: string;
    initialOutputFolder: string;
    initialOverwrite: boolean;
    commandPreviewPlatform?: PandocCommandPreviewPlatform;
}

export interface PandocExportDraftCurrentFile {
    path: string;
    name: string;
    basename: string;
}

export class PandocExportDraftController {
    private readonly catalog: PandocOptionCatalog;
    private readonly presets: PandocPresetManager;
    private draft: ProfileDraft;
    private outputFolder: string;
    private outputFileName: string;
    private overwrite: boolean;
    private optionIndex = 0;
    private readonly commandPreviewPlatform: PandocCommandPreviewPlatform;

    constructor(config: PandocExportDraftControllerConfig) {
        this.catalog = config.catalog;
        this.presets = new PandocPresetManager(config.profiles);
        if (config.initialProfileId) {
            this.presets.select(config.initialProfileId);
        }
        const draft = this.presets.selectedDraft();
        if (!draft) {
            throw new Error('Pandoc export profile not found.');
        }
        this.draft = draft;
        this.outputFolder = config.initialOutputFolder;
        this.outputFileName = `${config.currentFileBaseName}${this.currentProfile().extension}`;
        this.overwrite = config.initialOverwrite;
        this.commandPreviewPlatform = config.commandPreviewPlatform ?? 'posix';
    }

    currentDraft(): ProfileDraft {
        return this.draft;
    }

    currentProfile(): ExportProfile {
        return compileProfileDraft(this.draft, this.catalog);
    }

    currentOverwrite(): boolean {
        return this.overwrite;
    }

    setOverwrite(value: boolean): void {
        this.overwrite = value;
    }

    nextOptionIndex(): number {
        this.optionIndex += 1;
        return this.optionIndex - 1;
    }

    visibleDrafts(): ProfileDraft[] {
        return this.presets.visibleDrafts();
    }

    selectedDraftId(): string {
        return this.presets.selectedDraftId();
    }

    selectProfile(profileId: string): ProfileDraft | undefined {
        this.presets.select(profileId);
        const draft = this.presets.selectedDraft();
        if (!draft || draft.id !== profileId) return undefined;

        this.draft = draft;
        this.outputFileName = replaceExtension(this.outputFileName, this.currentProfile().extension);
        return this.draft;
    }

    addPreset(): ProfileDraft {
        this.draft = this.presets.addPreset();
        this.outputFileName = replaceExtension(this.outputFileName, this.currentProfile().extension);
        return this.draft;
    }

    deleteSelectedPreset(): boolean {
        if (!this.presets.deleteSelected()) return false;
        const draft = this.presets.selectedDraft();
        if (draft) {
            this.draft = draft;
            this.outputFileName = replaceExtension(this.outputFileName, this.currentProfile().extension);
        }
        return true;
    }

    resetSelectedPreset(): boolean {
        if (!this.presets.resetSelected()) return false;
        const draft = this.presets.selectedDraft();
        if (draft) {
            this.draft = draft;
            this.outputFileName = replaceExtension(this.outputFileName, this.currentProfile().extension);
        }
        return true;
    }

    restoreSelectedPreset(): boolean {
        if (!this.presets.restoreSelected()) return false;
        const draft = this.presets.selectedDraft();
        if (draft) {
            this.draft = draft;
            this.outputFileName = replaceExtension(this.outputFileName, this.currentProfile().extension);
        }
        return true;
    }

    canDeleteSelectedPreset(): boolean {
        return this.presets.canDeleteSelected();
    }

    canResetSelectedPreset(): boolean {
        return this.presets.canResetSelected();
    }

    canRestoreSelectedPreset(): boolean {
        return this.presets.canRestoreSelected();
    }

    selectedPresetIsSaved(): boolean {
        return this.presets.selectedIsSaved();
    }

    saveSelectedPreset(): ExportProfile[] {
        const profiles = this.presets.saveSelected(this.catalog);
        this.refreshSelectedDraft();
        return profiles;
    }

    savePresetDeletions(): ExportProfile[] {
        const profiles = this.presets.saveDeletions(this.catalog);
        this.refreshSelectedDraft();
        return profiles;
    }

    /** The file which an export with these variables writes. */
    outputPath(variables: ExportVariables): string {
        return resolveProfileOutputPath(this.currentProfile(), variables);
    }

    exportRequest(currentFile: PandocExportDraftCurrentFile): PandocExportRequest {
        return {
            currentFilePath: currentFile.path,
            currentFileName: currentFile.name,
            currentFileBaseName: currentFile.basename,
            profile: this.currentProfile(),
            outputFolder: this.outputFolder,
            outputFileName: this.outputFileNameForProfile(),
            overwrite: this.overwrite
        };
    }

    outputFileNameForProfile(): string {
        return replaceExtension(this.outputFileName, this.currentProfile().extension);
    }

    validationIssues(knownTemplateNames: string[]): ValidationIssue[] {
        return validateProfileDraft(this.draft, this.catalog, knownTemplateNames);
    }

    commandPreview(variables: ExportVariables): CommandPreview {
        return buildProfileDraftPreview(
            this.draft,
            this.catalog,
            variables,
            this.commandPreviewPlatform
        );
    }

    updateOutputFolder(value: string): void {
        this.outputFolder = value;
    }

    updateOutputFileName(value: string): void {
        this.outputFileName = value;
    }

    currentOutputFolder(): string {
        return this.outputFolder;
    }

    currentOutputFileName(): string {
        return this.outputFileName;
    }

    private refreshSelectedDraft(): void {
        const draft = this.presets.selectedDraft();
        if (!draft) return;

        this.draft = draft;
        this.outputFileName = replaceExtension(this.outputFileName, this.currentProfile().extension);
    }
}

export function replaceExportFileExtension(fileName: string, extension: string): string {
    return replaceExtension(fileName, extension);
}

function replaceExtension(fileName: string, extension: string): string {
    const index = fileName.lastIndexOf('.');
    if (index <= 0) {
        return `${fileName}${extension}`;
    }

    return `${fileName.slice(0, index)}${extension}`;
}
