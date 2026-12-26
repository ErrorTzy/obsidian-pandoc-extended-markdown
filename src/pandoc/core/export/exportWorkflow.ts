import { buildPandocProfileArgs } from '../args/profileArgs';
import { locatePandoc, runPandoc } from '../pandocCall';
import { renderExportTemplate } from '../templates/template';
import { outputFolderToRemember } from './exportPlan';
import { withProgramFolder } from '../pdf/latexEngines';
import { applyPdfPlan } from '../pdf/pdfPlan';
import { explainFailure, explainWarnings } from '../problems/explainProblem';
import { readNoteSource } from './noteSource';
import { findOverwrittenInput, outputPlans, overwritesInputMessage, planOutput } from './outputPlan';
import type { PdfPlan, PdfPlanRequest } from '../pdf/pdfPlan';
import type { PandocDesktopPort, PandocSystemPort } from '../ports';
import type {
    ExportProfile,
    ExportVariables,
    PandocCurrentFile,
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

        return this.runProfile(request.profile, context, previewOutputPath, signal);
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
        const { planPdf, settings, system } = this.config;
        // Relative paths in a profile start in the folder of the note.
        const cwd = variables.currentDir;
        try {
            await system.ensureParentDir(outputPath);
        } catch (error) {
            return this.toExportResult({ ok: false, stdout: '', stderr: '', error: String(error) }, outputPath, env);
        }
        if (profile.type === 'pandoc') {
            const source = await readNoteSource(system, variables.currentPath);
            const { pandocPath } = settings;
            // Without Pandoc, the user first has to install it.
            const isInstalled = await locatePandoc(system, { pandocPath, env }) !== undefined;
            const plan = isInstalled ? await planPdf?.({ profile, variables, source, env }) : undefined;
            if (plan?.problem) return { ok: false, outputPath, error: plan.problem.title, problem: plan.problem };

            const args = buildPandocProfileArgs({ profile: applyPdfPlan(profile, plan), variables, outputPath, source });
            const runEnv = plan?.engineFile ? withProgramFolder(env, plan.engineFile, system.pathDelimiter()) : env;
            const result = await runPandoc(system, args, { pandocPath, env: runEnv, cwd, signal });
            return this.toExportResult(result, outputPath, env, plan);
        }
        if (profile.shell !== true) {
            return { ok: false, outputPath, error: 'The shell command of this preset is not enabled.' };
        }

        const command = renderExportTemplate(profile.commandTemplate, variables);
        return this.toExportResult(await system.runShell({ command, cwd, env, signal }), outputPath, env);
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
        this.config.settings.lastExportProfileId = profile.id;
        this.config.settings.lastOutputFolder = outputFolder;

        await this.runPostExportAction(this.config.saveSettings, 'save Pandoc export settings');
    }

    private showOutput(profile: ExportProfile, outputPath: string): void {
        const { desktop, settings } = this.config;
        if (profile.revealOutputFile ?? settings.revealOutputFile) {
            void this.runPostExportAction(() => desktop.revealOutput(outputPath), 'reveal exported file');
        }
        if (profile.openOutputFile ?? settings.openOutputFile) {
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
