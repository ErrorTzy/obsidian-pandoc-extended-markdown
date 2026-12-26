import { buildCommandLine } from '../args/commandLine';
import { resolveProfileOutputPath } from '../args/profileArgs';
import { PandocPresetManager } from '../presetManager';
import { compileProfileDraft } from '../profileDraft';
import { extname } from '../utils/pathUtils';
import { templateVariableNames } from '../templates/templateVariables';
import { runExportWithNotices } from './exportNotices';
import { resolveRequestedOutputPath } from './exportPlan';
import { NO_SHELL_PREVIEW } from './exportWorkflow';
import type { PandocNoticePort, PandocPlatformInfo } from '../ports';
import type { PandocPreviewRequest, PandocPreviewResult } from '../preview/previewWorkflow';
import type { TemplateVariableContext } from '../templates/templateVariables';
import type { PandocOptionCatalog, ValidationIssue } from '../types';
import type {
    ExportProfile,
    PandocCurrentFile,
    PandocExportRequest,
    PandocExportResult
} from './types';

export interface PandocExportControllerConfig {
    profiles: ExportProfile[];
    initialProfileId?: string;
    catalog: PandocOptionCatalog;
    currentFile: PandocCurrentFile;
    /** The text of `currentFile`, if it could be read. */
    source?: string;
    outputFolder: string;
    platform: PandocPlatformInfo;
    notices: PandocNoticePort;
    /** `outputPath` is the file which the user asks for. */
    createTemplateContext: (outputPath: string) => TemplateVariableContext;
    renderPreview: (request: PandocPreviewRequest) => Promise<PandocPreviewResult>;
    stopPreview: () => Promise<void>;
    runExport: (request: PandocExportRequest, signal: AbortSignal) => Promise<PandocExportResult>;
}

/** The state and the actions of the export dialog, without its UI. */
export class PandocExportController {
    readonly presets: PandocPresetManager;
    private readonly config: PandocExportControllerConfig;
    private cancellation?: AbortController;

    constructor(config: PandocExportControllerConfig) {
        this.config = config;
        this.presets = new PandocPresetManager(config.profiles);
        if (config.initialProfileId) this.presets.select(config.initialProfileId);
    }

    request(): PandocExportRequest {
        const { catalog, currentFile, outputFolder } = this.config;
        return { currentFile, outputFolder, profile: compileProfileDraft(this.presets.selectedDraft(), catalog) };
    }

    templateContext(): TemplateVariableContext {
        return this.config.createTemplateContext(resolveRequestedOutputPath(this.request()));
    }

    commandLine(): string {
        const { platform, source } = this.config;
        return buildCommandLine(this.request().profile, this.templateContext().variables, platform, source);
    }

    validationIssues(): ValidationIssue[] {
        return this.presets.validateSelected(this.config.catalog, templateVariableNames(this.templateContext()));
    }

    async refreshPreview(): Promise<PandocPreviewResult> {
        if (this.validationIssues().some(isError)) {
            return { status: 'blocked', error: 'Fix command errors before previewing.' };
        }

        const request = this.request();
        const { profile } = request;
        if (profile.type !== 'pandoc') {
            return { status: 'unavailable', error: NO_SHELL_PREVIEW };
        }

        const outputPath = resolveProfileOutputPath(profile, this.templateContext().variables);
        return this.config.renderPreview({
            request,
            to: profile.to,
            extension: extname(outputPath) || profile.extension
        });
    }

    stopPreview(): Promise<void> {
        return this.config.stopPreview();
    }

    async export(): Promise<PandocExportResult> {
        const { notices, runExport } = this.config;
        const errors = this.validationIssues().filter(isError);
        if (errors.length > 0) {
            const error = `Fix ${errors.length} Pandoc export error(s) before exporting.`;
            notices.showError(error);
            return { ok: false, error };
        }

        await this.stopPreview();
        this.cancellation = new AbortController();
        return runExportWithNotices(notices, signal => runExport(this.request(), signal), this.cancellation);
    }

    /** Does nothing if no export runs. */
    cancelExport(): void {
        this.cancellation?.abort();
    }
}

function isError(issue: ValidationIssue): boolean {
    return issue.severity === 'error';
}
