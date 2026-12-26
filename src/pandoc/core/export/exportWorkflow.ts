import { buildPandocProfileArgs, resolveProfileOutputPath } from '../args/profileArgs';
import { runPandoc } from '../pandocCall';
import { renderExportTemplate } from '../templates/template';
import { outputFolderToRemember, resolveRequestedOutputPath } from './exportPlan';
import { readNoteSource } from './noteSource';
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
    system: Pick<PandocSystemPort, 'ensureParentDir' | 'exists' | 'readText' | 'runProcess' | 'runShell'>;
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
        const requestedPath = resolveRequestedOutputPath(request);
        let context = this.config.createVariableContext(currentFile, requestedPath);
        const profilePath = resolveProfileOutputPath(profile, context.variables);
        const outputPath = await this.confirmOutputPath(profilePath);
        if (!outputPath) {
            return { ok: false, error: EXPORT_CANCELLED };
        }
        if (outputPath !== profilePath && profilePath === requestedPath) {
            // The user now asks for this file, so `${outputPath}` and its parts follow.
            context = this.config.createVariableContext(currentFile, outputPath);
        }

        await this.config.system.ensureParentDir(outputPath);
        const result = toExportResult(await this.runProfile(profile, context, outputPath, signal), outputPath);
        // Pandoc may have written a part of the file.
        if (!result.ok) return signal?.aborted ? { ...result, error: EXPORT_CANCELLED } : result;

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

        const context = this.config.createVariableContext(
            request.currentFile,
            resolveRequestedOutputPath(request)
        );
        await this.config.system.ensureParentDir(previewOutputPath);

        return toExportResult(
            await this.runProfile(request.profile, context, previewOutputPath, signal),
            previewOutputPath
        );
    }

    async convertPreviewFile(
        { inputPath, outputPath, to, extraArgs = [] }: PandocPreviewConversion,
        env: Record<string, string>,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        const { settings, system } = this.config;
        const args = [inputPath, '-t', to, '-o', outputPath, ...extraArgs];
        const result = await runPandoc(system, args, { pandocPath: settings.pandocPath, env, signal });

        return toExportResult(result, outputPath);
    }

    private async runProfile(
        profile: ExportProfile,
        { variables, env }: PandocExportVariableContext,
        outputPath: string,
        signal?: AbortSignal
    ): Promise<PandocRunResult> {
        const { settings, system } = this.config;
        // Relative paths in a profile start in the folder of the note.
        const cwd = variables.currentDir;
        if (profile.type === 'pandoc') {
            const source = await readNoteSource(system, variables.currentPath);
            const args = buildPandocProfileArgs({ profile, variables, outputPath, source });
            return runPandoc(system, args, { pandocPath: settings.pandocPath, env, cwd, signal });
        }
        if (profile.shell !== true) {
            const error = 'The shell command of this preset is not enabled.';
            return { ok: false, stdout: '', stderr: '', error };
        }

        return system.runShell({
            command: renderExportTemplate(profile.commandTemplate, variables),
            cwd,
            env,
            signal
        });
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

function toExportResult(result: PandocRunResult, outputPath: string): PandocExportResult {
    if (result.ok) return { ok: true, outputPath };

    return { ok: false, outputPath, error: result.error || result.stderr || 'Pandoc failed without a message.' };
}
