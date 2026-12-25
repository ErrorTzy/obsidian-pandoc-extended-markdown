import { buildTemplateVariableContext, PandocExportWorkflowService } from '../../core';
import { getPandocEnv } from './pandocCalls';
import { buildFileVariables } from './workspace/exportVariables';
import type { PandocExportRequest, PandocExportResult, PandocPreviewConversion } from '../../core';
import type { ObsidianPandocGuiDependencies } from './dependencies';
import type { PandocExportPlugin } from './exportPlugin';

/** Exports notes of the vault. */
export class PandocExportManager {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;

    constructor(plugin: PandocExportPlugin, dependencies: ObsidianPandocGuiDependencies) {
        this.plugin = plugin;
        this.dependencies = dependencies;
    }

    exportFile(request: PandocExportRequest, signal?: AbortSignal): Promise<PandocExportResult> {
        return this.createWorkflow().exportFile(request, signal);
    }

    previewFile(
        request: PandocExportRequest,
        previewOutputPath: string,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        return this.createWorkflow().previewFile(request, previewOutputPath, signal);
    }

    convertPreviewFile(request: PandocPreviewConversion, signal?: AbortSignal): Promise<PandocExportResult> {
        const env = getPandocEnv(this.plugin, this.dependencies);
        return this.createWorkflow().convertPreviewFile(request, env, signal);
    }

    private createWorkflow(): PandocExportWorkflowService {
        const { desktop, runtimeEnv, system } = this.dependencies;
        const settings = this.plugin.settings.pandocExport;

        return new PandocExportWorkflowService({
            settings,
            system,
            desktop,
            saveSettings: () => this.plugin.saveSettings(),
            createVariableContext: (currentFile, outputPath) => {
                const variables = buildFileVariables(this.plugin, currentFile, outputPath, system.pathDelimiter());
                return {
                    variables: buildTemplateVariableContext(
                        variables,
                        settings.suggestRuntimeEnvVariables ? runtimeEnv : {}
                    ).variables,
                    env: getPandocEnv(this.plugin, this.dependencies, variables)
                };
            },
            onPostExportError: (label, error) => {
                console.warn(`Failed to ${label}.`, error);
            }
        });
    }
}
