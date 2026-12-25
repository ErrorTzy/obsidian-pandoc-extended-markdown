import type { App, PluginManifest, TFile } from 'obsidian';

import {
    buildPandocEnv,
    buildTemplateVariableContext,
    PandocExportExecutionService,
    PandocExportWorkflowService,
    type PandocExportWorkflowUserPort,
    type PandocExportVariableContext
} from '../../../core';
import type {
    ExportVariables,
    PandocSystemPort,
    PandocExportRequest,
    PandocExportResult,
    PandocExportSettings,
    PandocExportSystemPort,
    PandocPreviewConversion
} from '../../../core';
import {
    ObsidianPandocUserInteractionPort
} from '../notices/userInteractionPort';
import {
    buildFileVariables,
    getDefaultOutputFolder,
    getPluginVariables
} from '../workspace/exportVariables';
import {
    createObsidianPandocOsDependencies
} from '../../../obsidianDependencies';
import type {
    ObsidianPandocOsDependencyConfig
} from '../../../obsidianDependencies';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

export interface PandocExportManagerConfig extends Omit<ObsidianPandocOsDependencyConfig, 'system'> {
    app: App;
    manifest: PluginManifest;
    settings: PandocExportSettings;
    system?: PandocExportSystemPort & Pick<PandocSystemPort, 'pathDelimiter' | 'platform'>;
    saveSettings?: () => Promise<void>;
    platformEnvDefaults?: Record<string, string>;
    runtimeEnv?: Record<string, string>;
    user?: Partial<PandocExportWorkflowUserPort>;
}

type ResolvedPandocExportManagerConfig = Omit<PandocExportManagerConfig, 'system'> & {
    system: PandocExportSystemPort & Pick<PandocSystemPort, 'pathDelimiter' | 'platform'>;
};

export class PandocExportManager {
    private readonly config: ResolvedPandocExportManagerConfig;
    private readonly user: ObsidianPandocUserInteractionPort;
    private readonly workflow: PandocExportWorkflowService;

    constructor(config: PandocExportManagerConfig) {
        this.config = resolvePandocExportManagerConfig(config);
        this.user = new ObsidianPandocUserInteractionPort();
        this.workflow = this.createWorkflowService();
    }

    async exportFile(request: PandocExportRequest): Promise<PandocExportResult> {
        return this.workflow.exportFile({
            request,
            defaultOutputFolder: this.getDefaultOutputFolder(request.currentFilePath),
            createVariableContext: outputPath => this.createVariableContext(request, outputPath)
        });
    }

    async previewFile(
        request: PandocExportRequest,
        previewOutputPath: string
    ): Promise<PandocExportResult> {
        return this.workflow.previewFile({
            request,
            previewOutputPath,
            defaultOutputFolder: this.getDefaultOutputFolder(request.currentFilePath),
            createVariableContext: outputPath => this.createVariableContext(request, outputPath)
        });
    }

    async convertPreviewFile(request: PandocPreviewConversion): Promise<PandocExportResult> {
        return this.workflow.convertPreviewFile(
            request,
            this.createEnv(getPluginVariables(this.config))
        );
    }

    private createVariableContext(
        request: PandocExportRequest,
        outputPath: string,
    ): PandocExportVariableContext {
        const variables = buildFileVariables(this.config, {
            path: request.currentFilePath,
            name: request.currentFileName,
            basename: request.currentFileBaseName
        }, outputPath, this.config.system.pathDelimiter());

        return {
            variables: buildTemplateVariableContext(variables, {
                includeRuntimeEnv: this.config.settings.suggestRuntimeEnvVariables,
                runtimeEnv: this.config.runtimeEnv
            }).variables,
            env: this.createEnv(variables)
        };
    }

    private createEnv(variables: Partial<ExportVariables>): Record<string, string> {
        return buildPandocEnv(
            this.config.settings.env,
            variables,
            this.config.platformEnvDefaults,
            this.config.runtimeEnv
        );
    }

    private createExecutionService(): PandocExportExecutionService {
        return new PandocExportExecutionService({
            pandocPath: this.config.settings.pandocPath,
            system: this.config.system
        });
    }

    private createWorkflowService(): PandocExportWorkflowService {
        return new PandocExportWorkflowService({
            settings: this.config.settings,
            execution: this.createExecutionService(),
            system: this.config.system,
            user: this.config.user ?? {
                confirmOverwrite: path => this.user.confirmOverwrite(path),
                openOutput: path => this.user.openOutput(path),
                revealOutput: path => this.user.revealOutput(path)
            },
            saveSettings: this.config.saveSettings,
            onPostExportError: (label, error) => {
                console.warn(`Failed to ${label}.`, error);
            }
        });
    }

    private getDefaultOutputFolder(currentFilePath: string): string {
        return getDefaultOutputFolder(this.config.app, this.config.settings, currentFilePath);
    }
}

export function createPandocExportManager(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): PandocExportManager {
    return new PandocExportManager({
        app: plugin.app,
        manifest: plugin.manifest,
        settings: plugin.settings.pandocExport!,
        saveSettings: () => plugin.saveSettings(),
        system: dependencies.exportSystem,
        platformEnvDefaults: dependencies.platformEnvDefaults,
        runtimeEnv: dependencies.runtimeEnv,
        user: dependencies.exportUser
    });
}

export function createPandocExportRequestFromFile(
    file: TFile,
    options: Omit<PandocExportRequest, 'currentFilePath' | 'currentFileName' | 'currentFileBaseName'>
): PandocExportRequest {
    return {
        currentFilePath: file.path,
        currentFileName: file.name,
        currentFileBaseName: file.basename,
        ...options
    };
}

function resolvePandocExportManagerConfig(
    config: PandocExportManagerConfig
): ResolvedPandocExportManagerConfig {
    const dependencies = createObsidianPandocOsDependencies(config);

    return {
        ...config,
        platformEnvDefaults: config.platformEnvDefaults ?? dependencies.platformEnvDefaults,
        runtimeEnv: config.runtimeEnv ?? dependencies.runtimeEnv,
        system: config.system ?? dependencies.system,
        user: config.user ?? dependencies.user
    };
}
