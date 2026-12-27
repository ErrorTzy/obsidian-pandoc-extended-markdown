import { buildPandocProfileArgs } from '../args/profileArgs';
import { locatePandoc, runPandoc } from '../pandocCall';
import { buildShellCommand } from '../templates/shellCommand';
import { outputFolderToRemember } from './exportPlan';
import { rememberProfile } from './profileChoice';
import { withProgramFolder } from '../pdf/latexEngines';
import { withNoteFormat } from '../formats/noteSyntax';
import { toLatexEngine } from '../pdf/pdfOptions';
import { previewFilesFolder } from '../preview/previewSession';
import { explainFailure, explainWarnings } from '../problems/explainProblem';
import { basename, joinPath } from '../utils/pathUtils';
import { readNoteSource } from './noteSource';
import { findOverwrittenInput, outputPlans, overwritesInputMessage, planOutput } from './outputPlan';
import { applyPlans, planExport } from './plans';
import type { CitationPlan, CitationPlanRequest } from '../citations/citationPlan';
import type { FormatPlan, FormatPlanRequest } from '../formats/formatPlan';
import type { ExportPlans } from '../options/plannedValues';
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

export const NO_SHELL_PREVIEW = 'A preset which runs your own command has no preview.';
const EXPORT_CANCELLED = 'Export cancelled.';

export interface PandocExportVariableContext {
    variables: ExportVariables;
    env: Record<string, string>;
}

/** What an export has decided before Pandoc starts. `source` is the text of the note, if it could be read. */
interface RunPlans extends ExportPlans {
    source?: string;
}

export interface PandocExportWorkflowConfig {
    settings: PandocExportSettings;
    /** `outputPath` is the file which the user asks for. */
    createVariableContext: (currentFile: PandocCurrentFile, outputPath: string) => PandocExportVariableContext;
    system: Pick<
        PandocSystemPort,
        'ensureParentDir' | 'exists' | 'findProgram' | 'isSameFile' | 'pathDelimiter' | 'platform' | 'readText' |
        'remove' | 'runProcess' | 'runShell'
    >;
    /** Chooses the engine and the fonts for PDF files. Without it, these are left to Pandoc. */
    planPdf?: (request: Omit<PdfPlanRequest, 'remembered'>) => Promise<PdfPlan | undefined>;
    /** Decides about the citations. Without it, these are left to the preset. */
    planCitations?: (request: CitationPlanRequest) => Promise<CitationPlan | undefined>;
    /** Decides what the type of file needs. Without it, this is left to the preset. */
    planFormat?: (request: Omit<FormatPlanRequest, 'wordTemplate'> & { env: Record<string, string> }) =>
        Promise<FormatPlan | undefined>;
    /**
     * Draws the formulas in the web page `path`, which else stay as Pandoc has written them, as they do
     * when `signal` stops the export.
     */
    drawMath?: (path: string, signal?: AbortSignal) => Promise<void>;
    desktop: Pick<PandocDesktopPort, 'confirmOverwrite' | 'openOutput' | 'revealOutput'>;
    saveSettings: () => Promise<void>;
    /** For failures after the export, which do not make it fail. */
    onPostExportError: (label: string, error: unknown) => void;
}

/**
 * The files of the settings which no export replaces. An export as a list of sources, or of a note
 * without citations, does not read the list of the settings, so that its command does not name it.
 */
export function listKeptFiles({ citations }: Pick<PandocExportSettings, 'citations'>): string[] {
    return [citations.bibliography];
}

/** Runs exports, and the calls of Pandoc for previews. */
export class PandocExportWorkflowService {
    private readonly config: PandocExportWorkflowConfig;

    constructor(config: PandocExportWorkflowConfig) {
        this.config = config;
    }

    async exportFile(request: PandocExportRequest, signal?: AbortSignal): Promise<PandocExportResult> {
        const { currentFile, profile } = request;
        const createContext = this.rememberContexts(currentFile);
        // The plans come first, as they name files which the output must not replace.
        const plans = await this.planRun(profile, planOutput(request, createContext, this.config.system.platform()).context);
        const plan = await this.planOutput(request, createContext, plans);
        if (typeof plan === 'string') return { ok: false, error: plan };

        const { outputPath: profilePath, requestedPath } = plan;
        let { context } = plan;
        const outputPath = await this.confirmOutputPath(profilePath);
        if (!outputPath) {
            return { ok: false, error: EXPORT_CANCELLED };
        }
        if (outputPath !== profilePath && profilePath === requestedPath) {
            // The user now asks for this file, so `${outputPath}` and its parts follow.
            context = createContext(outputPath);
        }

        // The user may have chosen an input.
        const overwritten = await this.findOverwrittenInput({ ...plan, outputPath });
        if (overwritten) return { ok: false, error: overwritesInputMessage(overwritten) };

        const result = await this.runProfile(profile, context, outputPath, plans, signal);
        // Pandoc may have written a part of the file, or the whole page without the drawn formulas.
        if (signal?.aborted) return { ok: false, outputPath, error: EXPORT_CANCELLED };
        if (!result.ok) return result;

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
        const { profile } = request;
        if (profile.type !== 'pandoc') {
            // Its command would write to the real output file.
            return { ok: false, error: NO_SHELL_PREVIEW };
        }

        const context = await this.createPreviewContext(request, previewOutputPath);
        const result = await this.runProfile(profile, context, previewOutputPath, await this.planRun(profile, context), signal);
        // The dialog tells this with the options for citations.
        return result.problem?.id === 'sources-unknown' ? { ...result, problem: undefined } : result;
    }

    /**
     * The variables of a preview name a file in a folder next to it, with the name of the real output.
     * So what its options write besides the output, such as the images of `--extract-media` and a log,
     * stays out of the folders of the user.
     */
    private async createPreviewContext(
        request: PandocExportRequest,
        previewOutputPath: string
    ): Promise<PandocExportVariableContext> {
        const { system } = this.config;
        const { requestedPath } = planOutput(request, path => this.createContext(request, path), system.platform());
        const folder = previewFilesFolder(previewOutputPath);
        const path = joinPath(folder, basename(requestedPath));
        // Each preview can copy all images of the note, so that only those of the last one stay.
        await system.remove(folder).catch(() => undefined);
        await system.ensureParentDir(path);

        return this.createContext(request, path);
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
        plans: RunPlans,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        const { settings, system } = this.config;
        // Relative paths in a profile start in the folder of the note.
        const cwd = variables.currentDir;
        const problem = plans.citations?.problem ?? plans.pdf?.problem;
        // Before the folder is created, so that nothing is written.
        if (problem) return { ok: false, outputPath, error: problem.title, problem };
        try {
            await system.ensureParentDir(outputPath);
        } catch (error) {
            return this.toExportResult({ ok: false, stdout: '', stderr: '', error: String(error) }, outputPath, env);
        }
        if (profile.type === 'pandoc') {
            const { format, pdf, source } = plans;
            const args = buildPandocProfileArgs({
                profile: applyPlans(profile, plans), variables: withNoteFormat(variables, profile, source), outputPath, source
            });
            const runEnv = pdf?.engineFile ? withProgramFolder(env, pdf.engineFile, system.pathDelimiter()) : env;
            const result = await runPandoc(system, args, { pandocPath: settings.pandocPath, env: runEnv, cwd, signal });
            if (result.ok && format?.drawsMath) await this.drawMath(outputPath, signal);
            return this.toExportResult(result, outputPath, env, pdf);
        }
        if (profile.shell !== true) {
            return { ok: false, outputPath, error: 'Switch on “Allow this command to run” in the preset to run its command.' };
        }

        const shell = buildShellCommand(profile.commandTemplate, variables, system.platform());
        if ('error' in shell) return { ok: false, outputPath, error: shell.error };
        // The environment of Pandoc wins, so that the shell finds the same programs as an export without a command.
        const result = await system.runShell({ command: shell.command, cwd, env: { ...shell.env, ...env }, signal });
        return this.toExportResult(result, outputPath, env);
    }

    /** Decides what the export adds to the options of the preset. A command of the user gets nothing. */
    private async planRun(profile: ExportProfile, { variables, env }: PandocExportVariableContext): Promise<RunPlans> {
        if (profile.type !== 'pandoc') return {};
        const { planCitations, planFormat, planPdf, settings: { pandocPath }, system } = this.config;
        const source = await readNoteSource(system, variables.currentPath);
        // Without Pandoc, the user first has to install it.
        if (await locatePandoc(system, { pandocPath, env }) === undefined) return { source };

        const plans = await planExport<PandocExportVariableContext & { profile: PandocExportProfile }>({
            planCitations: planCitations && ((request, text) => planCitations({ ...request, source: text })),
            planPdf: planPdf && ((request, text) => planPdf({ ...request, source: text })),
            planFormat: planFormat && ((request, text) => planFormat({ ...request, source: text }))
        }, { profile, variables, env }, source);
        return { source, ...plans };
    }

    /** The formulas of Pandoc are also readable, so that a failure is no reason to lose the file. */
    private async drawMath(path: string, signal?: AbortSignal): Promise<void> {
        try {
            await this.config.drawMath?.(path, signal);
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
            engineSetBy: plan?.engineSetBy,
            engine: plan?.engineFile ? toLatexEngine(plan.engineFile) : undefined,
            canChooseFont
        });
        const error = result.error || result.stderr || 'Pandoc failed without a message.';
        return { ok: false, outputPath, error, problem };
    }

    /** Returns an output which overwrites no input, or a message if there is none. */
    private async planOutput(
        request: PandocExportRequest,
        createContext: (outputPath: string) => PandocExportVariableContext,
        plans: ExportPlans
    ): Promise<OutputPlan<PandocExportVariableContext> | string> {
        const { settings, system } = this.config;
        let overwritten: string | undefined;
        for (const plan of outputPlans(request, createContext, system.platform(), plans, listKeptFiles(settings))) {
            const input = await this.findOverwrittenInput(plan);
            if (!input) return plan;
            overwritten ??= input;
        }
        return overwritesInputMessage(overwritten!);
    }

    private createContext({ currentFile }: PandocExportRequest, outputPath: string): PandocExportVariableContext {
        return this.config.createVariableContext(currentFile, outputPath);
    }

    /** One export asks more than once for the variables of an output. */
    private rememberContexts(currentFile: PandocCurrentFile): (outputPath: string) => PandocExportVariableContext {
        const contexts = new Map<string, PandocExportVariableContext>();
        return outputPath => {
            const context = contexts.get(outputPath) ?? this.config.createVariableContext(currentFile, outputPath);
            contexts.set(outputPath, context);
            return context;
        };
    }

    private async findOverwrittenInput(files: CommandFiles & { outputPath: string }): Promise<string | undefined> {
        const { system } = this.config;
        const samePath = findOverwrittenInput(files, system.platform());
        if (samePath) return samePath;

        for (const input of files.inputPaths) {
            for (const path of [files.outputPath, ...files.logPaths]) {
                if (await this.isSameFile(path, input)) return input;
            }
        }
        return undefined;
    }

    /** Not every value of an option is a path. The system may refuse to look at one, and then it is no file. */
    private async isSameFile(a: string, b: string): Promise<boolean> {
        try {
            return await this.config.system.isSameFile(a, b);
        } catch {
            return false;
        }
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
