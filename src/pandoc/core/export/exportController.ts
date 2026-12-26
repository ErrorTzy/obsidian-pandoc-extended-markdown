import { buildCommandLine } from '../args/commandLine';
import { PandocPresetManager } from '../presetManager';
import { describeErrors } from '../validation';
import { compileProfileDraft } from '../profileDraft';
import { extname } from '../utils/pathUtils';
import { templateVariableNames } from '../templates/templateVariables';
import { changeDraftCitations } from '../citations/citationEdits';
import { applyCitationPlan, withCitedText } from '../citations/citationPlan';
import { applyFormatPlan } from '../formats/formatPlan';
import { withNoteFormat } from '../formats/noteSyntax';
import { applyPdfPlan } from '../pdf/pdfPlan';
import { isForeseen } from '../problems/missingCharacters';
import { setDraftPdfEngine } from '../pdf/pdfOptions';
import { runExportWithNotices } from './exportNotices';
import { NO_SHELL_PREVIEW } from './exportWorkflow';
import { FILE_TYPES, findFileType } from './fileTypes';
import { profileFileType, lastSlidesTypeId, rememberForType } from './profileChoice';
import { applySaveAs, cleanFileName, describeNameProblem, describeTarget } from './saveAs';
import { findOverwrittenInput, overwritesInputMessage, planOutput } from './outputPlan';
import type { FileType } from './fileTypes';
import type { OutputPlan } from './outputPlan';
import type { CitationChange } from '../citations/citationEdits';
import type { CitationPlan } from '../citations/citationPlan';
import type { FormatPlan } from '../formats/formatPlan';
import type { ExportPlans } from '../options/plannedValues';
import type { SaveAsChoice, SaveAsTarget } from './saveAs';
import type { PdfPlan } from '../pdf/pdfPlan';
import { ENGINE_ACTIONS, isCitationAction, isEngineAction } from '../problems/types';
import type { CitationAction, PandocProblemAction } from '../problems/types';
import type { PandocNoticePort, PandocPlatformInfo } from '../ports';
import type { PandocPreviewRequest, PandocPreviewResult } from '../preview/previewWorkflow';
import type { TemplateVariableContext } from '../templates/templateVariables';
import type { PandocOptionCatalog, ProfileDraft, ValidationIssue } from '../types';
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
    /** The presets which were used last, as in the settings. */
    lastProfileIds?: Record<string, string>;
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
    /** Decides about the citations, as the export will. */
    planCitations?: (request: PandocExportRequest, source?: string) => Promise<CitationPlan | undefined>;
    /** Decides what the type of file needs, as the export will. */
    planFormat?: (request: PandocExportRequest, source?: string) => Promise<FormatPlan | undefined>;
    /** Asks the user what an action needs. Returns nothing if the user cancels, or chooses in the dialog. */
    solveCitations?: (action: CitationAction, plan: CitationPlan) => Promise<CitationChange | undefined>;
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
    private citations?: CitationPlan;
    private format?: FormatPlan;
    private planCount = 0;
    private saveAs: SaveAsChoice = {};
    private lastProfileIds: Record<string, string>;

    constructor(config: PandocExportControllerConfig) {
        this.config = config;
        this.presets = new PandocPresetManager(config.profiles);
        this.lastProfileIds = { ...config.lastProfileIds };
        this.selectPreset(config.initialProfileId ?? this.presets.selectedDraft().id);
    }

    /** The type of file which the selected preset makes. */
    fileType(): FileType {
        return this.typeOf(this.presets.selectedDraft());
    }

    /** The presets which make a type of file. */
    presetsOfType(typeId: string): ProfileDraft[] {
        return this.presets.visibleDrafts().filter(draft => this.typeOf(draft).id === typeId);
    }

    /** The types which have no tile of their own, as far as there are presets for them. */
    otherTypes(): FileType[] {
        const types = new Map(FILE_TYPES.map(type => [type.id, type]));
        for (const draft of this.presets.visibleDrafts()) {
            const type = this.typeOf(draft);
            types.set(type.id, type);
        }
        return [...types.values()].filter(({ id, tile }) => tile === 'more' && this.presetsOfType(id).length > 0);
    }

    selectPreset(id: string): void {
        this.presets.select(id);
        this.lastProfileIds = rememberForType(this.lastProfileIds, this.fileType(), this.presets.selectedDraft().id);
    }

    /**
     * Selects the preset which was used last for a type of file, or its built-in one. That one is also
     * there if the user has deleted it, but then it is not saved.
     */
    selectType(typeId: string): void {
        const ids = this.presetsOfType(typeId).map(({ id }) => id);
        const { builtInId } = findFileType(typeId) ?? {};
        const id = [this.lastProfileIds[typeId], builtInId].find(item => item !== undefined && ids.includes(item)) ?? ids[0];
        if (id === undefined && builtInId !== undefined) this.presets.borrowBuiltIn(builtInId);
        this.selectPreset(id ?? builtInId ?? this.presets.selectedDraft().id);
    }

    /** Selects the kind of slides which was used last. */
    selectSlides(): void {
        this.selectType(lastSlidesTypeId(this.lastProfileIds) ?? 'powerpoint');
    }

    /** Where the file of the export goes. */
    target(): SaveAsTarget {
        const { name } = this.saveAs;
        const isUsable = name === undefined || !describeNameProblem(name, this.config.platform);
        // The part before a slash is no folder, but still a part of a wrong name.
        const request = this.request(isUsable ? this.saveAs : { ...this.saveAs, name: undefined });
        const target = describeTarget(request.profile, this.planOutput(request).context.variables);
        return isUsable ? target : { ...target, name };
    }

    /** Sets the name of the file for this export, which may be typed with its extension. */
    setOutputName(text: string): void {
        this.saveAs = { ...this.saveAs, name: cleanFileName(text, this.target().extension) };
    }

    setOutputFolder(folder: string): void {
        this.saveAs = { ...this.saveAs, folder };
    }

    /** Goes back to the file which the preset names. */
    resetTarget(): void {
        this.saveAs = {};
    }

    /** Why there cannot be a file with this name, or nothing. */
    targetProblem(): string | undefined {
        const { platform } = this.config;
        const nameProblem = this.saveAs.name === undefined ? undefined : describeNameProblem(this.saveAs.name, platform);
        if (nameProblem) return nameProblem;
        const overwritten = findOverwrittenInput(this.planOutput(), platform);
        return overwritten && overwritesInputMessage(overwritten);
    }

    request({ name, folder } = this.saveAs): PandocExportRequest {
        const { catalog, currentFile, outputFolder } = this.config;
        return {
            currentFile,
            outputFolder: folder ?? outputFolder,
            outputName: name,
            profile: applySaveAs(compileProfileDraft(this.presets.selectedDraft(), catalog), { name, folder })
        };
    }

    templateContext(): TemplateVariableContext {
        return this.planOutput().context;
    }

    /** Before `updatePdfPlan`, the command does not have the citations, and the engine and fonts for a PDF. */
    commandLine(): string {
        const { platform, source } = this.config;
        const { profile } = this.request();
        const planned = profile.type === 'pandoc' ?
            applyPdfPlan(applyCitationPlan(applyFormatPlan(profile, this.format), this.citations), this.plan) :
            profile;
        return buildCommandLine(planned, this.templateContext().variables, platform, source);
    }

    /** What was chosen for the PDF, if the preset makes one. */
    pdfPlan(): PdfPlan | undefined {
        return this.plan;
    }

    plans(): ExportPlans {
        return { citations: this.citations, format: this.format, pdf: this.plan };
    }

    /** What is done with the citations of the note, if it has some. */
    citationPlan(): CitationPlan | undefined {
        return this.citations;
    }

    changeCitations(change: CitationChange): void {
        if (this.citations) changeDraftCitations(this.presets.selectedDraft(), change, this.citations);
    }

    /** Adapts the citations, the engine, and the fonts to the command. Returns false if there is a newer update. */
    async updatePdfPlan(): Promise<boolean> {
        this.planCount += 1;
        const count = this.planCount;
        const { planCitations, planFormat, planPdf, source } = this.config;
        const request = this.request();
        const citations = planCitations && await planCitations(request, source);
        const plan = await planPdf?.(request, withCitedText(source, citations));
        const format = await planFormat?.(request, source);
        if (count !== this.planCount) return false;

        this.format = format;
        this.plan = plan;
        this.citations = citations;
        return true;
    }

    /** Does what the user has chosen after a problem. Returns whether it makes sense to try again. */
    async solveProblem(action: PandocProblemAction): Promise<boolean> {
        if (isEngineAction(action)) {
            setDraftPdfEngine(this.presets.selectedDraft(), ENGINE_ACTIONS[action]);
            this.config.onPresetChange?.();
            return true;
        }
        if (isCitationAction(action)) {
            const change = this.citations && await this.config.solveCitations?.(action, this.citations);
            if (!change) return false;
            this.changeCitations(change);
            this.config.onPresetChange?.();
            return true;
        }
        return await this.config.solveProblem?.(action) ?? false;
    }

    validationIssues(): ValidationIssue[] {
        const issues = this.presetIssues();
        const problem = this.targetProblem();

        return problem ? [...issues, { severity: 'error', message: problem }] : issues;
    }

    /** The problems of the preset, without those of the file which this export writes. */
    presetIssues(): ValidationIssue[] {
        return this.presets.validateSelected(this.config.catalog, templateVariableNames(this.templateContext()));
    }

    async refreshPreview(): Promise<PandocPreviewResult> {
        const error = describeErrors('To see a preview:', this.presetIssues());
        if (error) return { status: 'blocked', error };

        const request = this.request();
        const { profile } = request;
        if (profile.type !== 'pandoc') {
            return { status: 'unavailable', error: NO_SHELL_PREVIEW };
        }

        const { outputPath } = this.planOutput();
        const result = await this.config.renderPreview({
            request,
            to: profile.to,
            extension: extname(outputPath) || profile.extension
        });
        // The plan has already said it, and what helps.
        return result.status === 'ready' && isForeseen(result.problem, this.plan) ? { ...result, problem: undefined } : result;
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

    private typeOf(draft: ProfileDraft): FileType {
        return profileFileType(compileProfileDraft(draft, this.config.catalog));
    }

    private planOutput(request = this.request()): OutputPlan<TemplateVariableContext> {
        const { createTemplateContext, platform, source } = this.config;
        const { profile } = request;
        return planOutput(request, outputPath => {
            const context = createTemplateContext(outputPath);
            const { variables } = context;
            return profile.type === 'pandoc' ? { ...context, variables: withNoteFormat(variables, profile, source) } : context;
        }, platform);
    }
}
