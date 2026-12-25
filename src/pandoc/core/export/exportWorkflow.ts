import type {
    PandocUserInteractionPort
} from '../ports';
import type {
    ExportProfile,
    ExportVariables,
    PandocExportRequest,
    PandocExportResult,
    PandocExportSettings,
    PandocRunResult
} from './types';
import {
    resolveProfileOutputPath
} from '../args/profileArgs';
import {
    outputFolderToRemember,
    resolveRequestedOutputPath
} from './exportPlan';
import type {
    PandocExportExecutionService,
    PandocExportSystemPort
} from './exportService';

export type PandocExportWorkflowUserPort = Pick<
    PandocUserInteractionPort,
    'confirmOverwrite' | 'openOutput' | 'revealOutput'
>;

export interface PandocExportVariableContext {
    variables: ExportVariables;
    env: Record<string, string>;
}

export interface PandocExportWorkflowConfig {
    settings: PandocExportSettings;
    execution: PandocExportExecutionService;
    system: Pick<PandocExportSystemPort, 'exists'>;
    user?: Partial<PandocExportWorkflowUserPort>;
    saveSettings?: () => Promise<void>;
    onPostExportError?: (label: string, error: unknown) => void;
}

export interface RunPandocExportWorkflowRequest {
    request: PandocExportRequest;
    defaultOutputFolder: string;
    createVariableContext: (outputPath: string) => PandocExportVariableContext;
}

export interface RunPandocPreviewWorkflowRequest {
    request: PandocExportRequest;
    defaultOutputFolder: string;
    previewOutputPath: string;
    createVariableContext: (outputPath: string) => PandocExportVariableContext;
}

export interface ConvertPandocPreviewWorkflowRequest {
    inputPath: string;
    outputPath: string;
    to: string;
    cwd?: string;
    extraArgs?: string[];
}

export class PandocExportWorkflowService {
    private readonly config: PandocExportWorkflowConfig;

    constructor(config: PandocExportWorkflowConfig) {
        this.config = config;
    }

    async exportFile(
        workflowRequest: RunPandocExportWorkflowRequest
    ): Promise<PandocExportResult> {
        const { request, createVariableContext } = workflowRequest;
        const { profile } = request;
        const requestedPath = resolveRequestedOutputPath(
            request,
            workflowRequest.defaultOutputFolder
        );
        let context = createVariableContext(requestedPath);
        const profilePath = resolveProfileOutputPath(profile, context.variables);
        const outputPath = await this.confirmOutputPath(profilePath, request);
        if (!outputPath) {
            return { ok: false, profile, error: 'Export cancelled.' };
        }
        if (outputPath !== profilePath && profilePath === requestedPath) {
            // The user now asks for this file, so `${outputPath}` and its parts follow.
            context = createVariableContext(outputPath);
        }

        await this.config.execution.ensureOutputDir(outputPath);
        const result = await this.runProfile(profile, context, outputPath);
        if (!result.ok) {
            return {
                ok: false,
                profile,
                outputPath,
                result,
                error: result.error || result.stderr
            };
        }

        await this.rememberExport(profile, outputFolderToRemember(profile, {
            requested: requestedPath,
            profile: profilePath,
            written: outputPath
        }));
        this.showOutput(profile, outputPath);

        return { ok: true, profile, outputPath, result };
    }

    async previewFile(
        workflowRequest: RunPandocPreviewWorkflowRequest
    ): Promise<PandocExportResult> {
        const { request, previewOutputPath } = workflowRequest;
        const { profile } = request;
        if (profile.type !== 'pandoc') {
            return { ok: false, profile, error: 'Preview is available for Pandoc profiles only.' };
        }

        const context = workflowRequest.createVariableContext(resolveRequestedOutputPath(
            request,
            workflowRequest.defaultOutputFolder
        ));
        await this.config.execution.ensureOutputDir(previewOutputPath);
        const result = await this.runProfile(profile, context, previewOutputPath);

        return {
            ok: result.ok,
            profile,
            outputPath: previewOutputPath,
            result,
            error: result.ok ? undefined : result.error || result.stderr
        };
    }

    async convertPreviewFile(
        request: ConvertPandocPreviewWorkflowRequest
    ): Promise<PandocExportResult> {
        await this.config.execution.ensureOutputDir(request.outputPath);
        const result = await this.config.execution.convertPreviewFile({
            ...request,
            env: this.config.settings.env
        });

        if (!result.ok) {
            return {
                ok: false,
                outputPath: request.outputPath,
                result,
                error: result.error || result.stderr
            };
        }

        return { ok: true, outputPath: request.outputPath, result };
    }

    private runProfile(
        profile: ExportProfile,
        context: PandocExportVariableContext,
        outputPath: string
    ): Promise<PandocRunResult> {
        const { variables, env } = context;

        return profile.type === 'pandoc' ?
            this.config.execution.runPandocProfile({ profile, variables, env, outputPath }) :
            this.config.execution.runCustomProfile({ profile, variables, env });
    }

    private async confirmOutputPath(
        outputPath: string,
        request: PandocExportRequest
    ): Promise<string | undefined> {
        if (!this.config.settings.showOverwriteConfirmation || request.overwrite) {
            return outputPath;
        }
        if (!await this.config.system.exists(outputPath)) {
            return outputPath;
        }

        return this.config.user?.confirmOverwrite?.(outputPath);
    }

    private async rememberExport(profile: ExportProfile, outputFolder: string): Promise<void> {
        this.config.settings.lastExportProfileId = profile.id;
        this.config.settings.lastOutputFolder = outputFolder;

        await this.runPostExportAction(
            () => this.config.saveSettings?.(),
            'save Pandoc export settings'
        );
    }

    private showOutput(profile: ExportProfile, outputPath: string): void {
        if (profile.revealOutputFile ?? this.config.settings.revealOutputFile) {
            void this.runPostExportAction(
                () => this.config.user?.revealOutput?.(outputPath),
                'reveal exported file'
            );
        }
        if (profile.openOutputFile ?? this.config.settings.openOutputFile) {
            void this.runPostExportAction(
                () => this.config.user?.openOutput?.(outputPath),
                'open exported file'
            );
        }
    }

    private async runPostExportAction(
        action: () => Promise<void> | void | undefined,
        label: string
    ): Promise<void> {
        try {
            await action();
        } catch (error) {
            this.config.onPostExportError?.(label, error);
        }
    }
}
