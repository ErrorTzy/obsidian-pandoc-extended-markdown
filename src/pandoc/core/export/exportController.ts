import { buildCommandLine } from '../args/commandLine';
import { PandocPresetManager } from '../presetManager';
import { describeErrors } from '../validation';
import { compileProfileDraft } from '../profileDraft';
import { extname } from '../utils/pathUtils';
import { templateVariableNames } from '../templates/templateVariables';
import { applyPdfPlan } from '../pdf/pdfPlan';
import { removeDraftPdfEngine } from '../pdf/pdfOptions';
import { runExportWithNotices } from './exportNotices';
import { NO_SHELL_PREVIEW } from './exportWorkflow';
import { findOverwrittenInput, overwritesInputMessage, planOutput } from './outputPlan';
import type { OutputPlan } from './outputPlan';
import type { PdfPlan } from '../pdf/pdfPlan';
import type { PandocProblemAction } from '../problems/types';
import type { PandocNoticePort, PandocPlatformInfo } from '../ports';
import type { PandocPreviewRequest, PandocPreviewResult } from '../preview/previewWorkflow';
import type { TemplateVariableContext } from '../templates/templateVariables';
import type { PandocOptionCatalog, ValidationIssue } from '../types';
import type {
    ExportProfile,
    PandocCurrentFile,
    PandocExportRequest,
    PandocExportResult,
    PandocExportRun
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
    /** Chooses the engine and the fonts for a PDF, as the export will. */
    planPdf?: (request: PandocExportRequest, source?: string) => Promise<PdfPlan | undefined>;
    /** Does what the user has chosen after a problem. Returns whether it makes sense to try again. */
    solveProblem?: (action: PandocProblemAction) => Promise<boolean>;
    /** Is called when the solution of a problem has changed the preset. */
    onPresetChange?: () => void;
    /** Is called when an export has succeeded after a problem was solved. */
    onSolvedExport?: () => void;
}

/** The state and the actions of the export dialog, without its UI. */
export class PandocExportController {
    readonly presets: PandocPresetManager;
    private readonly config: PandocExportControllerConfig;
    private cancellation?: AbortController;
    private plan?: PdfPlan;
    private planCount = 0;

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
        return this.planOutput().context;
    }

    /** Before `updatePdfPlan`, the command does not have the engine and the fonts for a PDF. */
    commandLine(): string {
        const { platform, source } = this.config;
        const { profile } = this.request();
        const planned = profile.type === 'pandoc' ? applyPdfPlan(profile, this.plan) : profile;
        return buildCommandLine(planned, this.templateContext().variables, platform, source);
    }

    /** What was chosen for the PDF, if the preset makes one. */
    pdfPlan(): PdfPlan | undefined {
        return this.plan;
    }

    /** Adapts the engine and the fonts to the command. Returns false if there is a newer update. */
    async updatePdfPlan(): Promise<boolean> {
        this.planCount += 1;
        const count = this.planCount;
        const plan = await this.config.planPdf?.(this.request(), this.config.source);
        if (count !== this.planCount) return false;

        this.plan = plan;
        return true;
    }

    /** Does what the user has chosen after a problem. Returns whether it makes sense to try again. */
    async solveProblem(action: PandocProblemAction): Promise<boolean> {
        if (action === 'use-automatic') {
            removeDraftPdfEngine(this.presets.selectedDraft());
            this.config.onPresetChange?.();
            return true;
        }
        return await this.config.solveProblem?.(action) ?? false;
    }

    validationIssues(): ValidationIssue[] {
        const plan = this.planOutput();
        const issues = this.presets.validateSelected(this.config.catalog, templateVariableNames(plan.context));
        const overwritten = findOverwrittenInput(plan, this.config.platform);

        return overwritten ?
            [...issues, { severity: 'error', message: overwritesInputMessage(overwritten) }] :
            issues;
    }

    async refreshPreview(): Promise<PandocPreviewResult> {
        const error = describeErrors('To see a preview:', this.validationIssues());
        if (error) return { status: 'blocked', error };

        const request = this.request();
        const { profile } = request;
        if (profile.type !== 'pandoc') {
            return { status: 'unavailable', error: NO_SHELL_PREVIEW };
        }

        const { outputPath } = this.planOutput();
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
        const { notices } = this.config;
        const error = describeErrors('Before the export:', this.validationIssues());
        if (error) {
            notices.showError(error);
            return { ok: false, error };
        }

        await this.stopPreview();
        this.cancellation = new AbortController();
        return runExportWithNotices(notices, this.createRun(), this.cancellation);
    }

    private createRun(onSuccess?: () => void): PandocExportRun {
        const { onSolvedExport, runExport } = this.config;
        return async signal => {
            const result = await runExport(this.request(), signal);
            if (result.ok) onSuccess?.();
            return result.problem ? {
                ...result,
                // Unlike a stored preset, the draft keeps the solution.
                solve: async action => await this.solveProblem(action) ? this.createRun(onSolvedExport) : undefined
            } : result;
        };
    }

    /** Does nothing if no export runs. */
    cancelExport(): void {
        this.cancellation?.abort();
    }

    private planOutput(): OutputPlan<TemplateVariableContext> {
        const { createTemplateContext, platform } = this.config;
        return planOutput(this.request(), createTemplateContext, platform);
    }
}
