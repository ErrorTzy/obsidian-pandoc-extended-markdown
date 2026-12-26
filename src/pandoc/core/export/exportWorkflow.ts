import { buildPandocProfileArgs } from '../args/profileArgs';
import { locatePandoc, runPandoc } from '../pandocCall';
import { renderExportTemplate } from '../templates/template';
import { outputFolderToRemember } from './exportPlan';
import { rememberProfile } from './profileChoice';
import { withProgramFolder } from '../pdf/latexEngines';
import { applyFormatPlan } from '../formats/formatPlan';
import { withNoteFormat } from '../formats/noteSyntax';
import { applyCitationPlan, withCitedText } from '../citations/citationPlan';
import { toLatexEngine } from '../pdf/pdfOptions';
import { applyPdfPlan } from '../pdf/pdfPlan';
import { explainFailure, explainWarnings } from '../problems/explainProblem';
import { readNoteSource } from './noteSource';
import { findOverwrittenInput, outputPlans, overwritesInputMessage, planOutput } from './outputPlan';
import type { CitationPlan, CitationPlanRequest } from '../citations/citationPlan';
import type { FormatPlan, FormatPlanRequest } from '../formats/formatPlan';
import type { PdfPlan, PdfPlanRequest } from '../pdf/pdfPlan';
import type { PandocDesktopPort, PandocSystemPort } from '../ports';
import type {
    ExportProfile,
    ExportVariables,
    PandocCurrentFile,
    PandocExportProfile,
    PandocExportRequest,
    PandocExportResult,
    PandocExportSettings,
    PandocPreviewConversion,
    PandocRunResult
} from './types';
import type { CommandFiles, OutputPlan } from './outputPlan';

export const NO_SHELL_PREVIEW = 'Presets with a shell command have no preview.';
const EXPORT_CANCELLED = 'Export cancelled.';

export interface PandocExportVariableContext {
    variables: ExportVariables;
    env: Record<string, string>;
}

export interface PandocExportWorkflowConfig {
    settings: PandocExportSettings;
    /** `outputPath` is the file which the user asks for. */
    createVariableContext: (currentFile: PandocCurrentFile, outputPath: string) => PandocExportVariableContext;
    system: Pick<
        PandocSystemPort,
        'ensureParentDir' | 'exists' | 'findProgram' | 'isSameFile' | 'pathDelimiter' | 'platform' | 'readText' |
        'runProcess' | 'runShell'
    >;
    /** Chooses the engine and the fonts for PDF files. Without it, these are left to Pandoc. */
    planPdf?: (request: Omit<PdfPlanRequest, 'remembered'>) => Promise<PdfPlan | undefined>;
    /** Decides about the citations. Without it, these are left to the preset. */
    planCitations?: (request: CitationPlanRequest) => Promise<CitationPlan | undefined>;
    /** Decides what the type of file needs. Without it, this is left to the preset. */
    planFormat?: (request: Omit<FormatPlanRequest, 'wordTemplate'> & { env: Record<string, string> }) =>
        Promise<FormatPlan | undefined>;
    /** Draws the formulas in the web page `path`, which else stay as Pandoc has written them. */
    drawMath?: (path: string) => Promise<void>;
    desktop: Pick<PandocDesktopPort, 'confirmOverwrite' | 'openOutput' | 'revealOutput'>;
    saveSettings: () => Promise<void>;
    /** For failures after the export, which do not make it fail. */
    onPostExportError: (label: string, error: unknown) => void;
}

/** Runs exports, and the calls of Pandoc for previews. */
export class PandocExportWorkflowService {
    private readonly config: PandocExportWorkflowConfig;

    constructor(config: PandocExportWorkflowConfig) {
        this.config = config;
    }

    async exportFile(request: PandocExportRequest, signal?: AbortSignal): Promise<PandocExportResult> {
        const { currentFile, profile } = request;
        const plan = await this.planOutput(request);
        if (typeof plan === 'string') return { ok: false, error: plan };

        const { outputPath: profilePath, requestedPath } = plan;
        let { context } = plan;
        const outputPath = await this.confirmOutputPath(profilePath);
        if (!outputPath) {
            return { ok: false, error: EXPORT_CANCELLED };
        }
        if (outputPath !== profilePath && profilePath === requestedPath) {
            // The user now asks for this file, so `${outputPath}` and its parts follow.
            context = this.config.createVariableContext(currentFile, outputPath);
        }

        // The user may have chosen an input.
        const overwritten = await this.findOverwrittenInput({ ...plan, outputPath });
        if (overwritten) return { ok: false, error: overwritesInputMessage(overwritten) };

        const result = await this.runProfile(profile, context, outputPath, signal);
        // Pandoc may have written a part of the file.
        if (!result.ok) return signal?.aborted ? { ok: false, outputPath, error: EXPORT_CANCELLED } : result;

        await this.rememberExport(profile, outputFolderToRemember(profile, {
            requested: requestedPath,
            profile: profilePath,
            written: outputPath
        }));
        this.showOutput(profile, outputPath);

        return result;
    }

    async previewFile(
        request: PandocExportRequest,
        previewOutputPath: string,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        if (request.profile.type !== 'pandoc') {
            // Its command would write to the real output file.
            return { ok: false, error: NO_SHELL_PREVIEW };
        }

        const { context } = planOutput(request, path => this.createContext(request, path), this.config.system.platform());

        const result = await this.runProfile(request.profile, context, previewOutputPath, signal);
        // The dialog tells this with the options for citations.
        return result.problem?.id === 'sources-unknown' ? { ...result, problem: undefined } : result;
    }

    async convertPreviewFile(
        { inputPath, outputPath, to, extraArgs = [] }: PandocPreviewConversion,
        env: Record<string, string>,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        const { settings, system } = this.config;
        const args = [inputPath, '-t', to, '-o', outputPath, ...extraArgs];
        const result = await runPandoc(system, args, { pandocPath: settings.pandocPath, env, signal });

        return this.toExportResult(result, outputPath, env);
    }

    private async runProfile(
        profile: ExportProfile,
        { variables, env }: PandocExportVariableContext,
        outputPath: string,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        const { settings, system } = this.config;
        // Relative paths in a profile start in the folder of the note.
        const cwd = variables.currentDir;
        const plans = profile.type === 'pandoc' ? await this.planRun(profile, variables, env) : undefined;
        const problem = plans?.citations?.problem ?? plans?.pdf?.problem;
        // Before the folder is created, so that nothing is written.
        if (problem) return { ok: false, outputPath, error: problem.title, problem };
        try {
            await system.ensureParentDir(outputPath);
        } catch (error) {
            return this.toExportResult({ ok: false, stdout: '', stderr: '', error: String(error) }, outputPath, env);
        }
        if (profile.type === 'pandoc') {
            const { citations, format, pdf, source } = plans!;
            const planned = applyPdfPlan(applyCitationPlan(applyFormatPlan(profile, format), citations), pdf);
            const args = buildPandocProfileArgs({
                profile: planned, variables: withNoteFormat(variables, profile, source), outputPath, source
            });
            const runEnv = pdf?.engineFile ? withProgramFolder(env, pdf.engineFile, system.pathDelimiter()) : env;
            const result = await runPandoc(system, args, { pandocPath: settings.pandocPath, env: runEnv, cwd, signal });
            if (result.ok && format?.drawsMath && !profile.withoutArgs?.includes('--mathml')) await this.drawMath(outputPath);
            return this.toExportResult(result, outputPath, env, pdf);
        }
        if (profile.shell !== true) {
            return { ok: false, outputPath, error: 'The shell command of this preset is not enabled.' };
        }

        const command = renderExportTemplate(profile.commandTemplate, variables);
        return this.toExportResult(await system.runShell({ command, cwd, env, signal }), outputPath, env);
    }

    /** Decides what the export adds to the options of the preset. */
    private async planRun(
        profile: PandocExportProfile,
        variables: ExportVariables,
        env: Record<string, string>
    ): Promise<{ source?: string; citations?: CitationPlan; format?: FormatPlan; pdf?: PdfPlan }> {
        const { planCitations, planFormat, planPdf, settings: { pandocPath }, system } = this.config;
        const source = await readNoteSource(system, variables.currentPath);
        // Without Pandoc, the user first has to install it.
        if (await locatePandoc(system, { pandocPath, env }) === undefined) return { source };

        const citations = await planCitations?.({ profile, variables, source });
        if (citations?.problem) return { source, citations };
        const pdf = await planPdf?.({ profile, variables, source: withCitedText(source, citations), env });
        const format = await planFormat?.({ profile, variables, source, env });
        return { source, citations, format, pdf };
    }

    /** The formulas of Pandoc are also readable, so that a failure is no reason to lose the file. */
    private async drawMath(path: string): Promise<void> {
        try {
            await this.config.drawMath?.(path);
        } catch (error) {
            this.config.onPostExportError('draw the formulas like Obsidian', error);
        }
    }

    private async toExportResult(
        result: PandocRunResult,
        outputPath: string,
        env: Record<string, string>,
        plan?: PdfPlan
    ): Promise<PandocExportResult> {
        const canChooseFont = plan?.fonts.some(({ setBy }) => !setBy);
        if (result.ok) return { ok: true, outputPath, problem: explainWarnings(result.stderr, { canChooseFont }) };

        const problem = await explainFailure(result, {
            system: this.config.system,
            env,
            hasOwnEngine: plan?.engineSetBy === 'preset',
            engine: plan?.engineFile ? toLatexEngine(plan.engineFile) : undefined,
            canChooseFont
        });
        const error = result.error || result.stderr || 'Pandoc failed without a message.';
        return { ok: false, outputPath, error, problem };
    }

    /** Returns an output which overwrites no input, or a message if there is none. */
    private async planOutput(
        request: PandocExportRequest
    ): Promise<OutputPlan<PandocExportVariableContext> | string> {
        let overwritten: string | undefined;
        for (const plan of outputPlans(request, path => this.createContext(request, path))) {
            const input = await this.findOverwrittenInput(plan);
            if (!input) return plan;
            overwritten ??= input;
        }
        return overwritesInputMessage(overwritten!);
    }

    private createContext({ currentFile }: PandocExportRequest, outputPath: string): PandocExportVariableContext {
        return this.config.createVariableContext(currentFile, outputPath);
    }

    private async findOverwrittenInput(files: CommandFiles & { outputPath: string }): Promise<string | undefined> {
        const { system } = this.config;
        const samePath = findOverwrittenInput(files, system.platform());
        if (samePath) return samePath;

        for (const input of files.inputPaths) {
            for (const path of [files.outputPath, ...files.logPaths]) {
                if (await system.isSameFile(path, input)) return input;
            }
        }
        return undefined;
    }

    private async confirmOutputPath(outputPath: string): Promise<string | undefined> {
        const { desktop, settings, system } = this.config;
        const mustAsk = settings.showOverwriteConfirmation && await system.exists(outputPath);

        return mustAsk ? desktop.confirmOverwrite(outputPath) : outputPath;
    }

    private async rememberExport(profile: ExportProfile, outputFolder: string): Promise<void> {
        rememberProfile(this.config.settings, profile);
        this.config.settings.lastOutputFolder = outputFolder;

        await this.runPostExportAction(this.config.saveSettings, 'save Pandoc export settings');
    }

    private showOutput(profile: ExportProfile, outputPath: string): void {
        const { desktop, settings } = this.config;
        const afterExport = profile.afterExport ?? settings.afterExport;
        if (afterExport === 'folder') {
            void this.runPostExportAction(() => desktop.revealOutput(outputPath), 'reveal exported file');
        }
        if (afterExport === 'open') {
            void this.runPostExportAction(() => desktop.openOutput(outputPath), 'open exported file');
        }
    }

    private async runPostExportAction(action: () => Promise<void>, label: string): Promise<void> {
        try {
            await action();
        } catch (error) {
            this.config.onPostExportError(label, error);
        }
    }
}
