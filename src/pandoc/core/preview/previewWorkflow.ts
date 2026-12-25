import { selectPreviewFormat } from './previewFormats';
import type {
    OdtPreviewAddonSettings,
    PandocExportRequest,
    PandocExportResult,
    PandocPreviewConversion
} from '../export/types';
import type { PandocPreviewRendererPort } from '../ports';
import type { PandocPreviewRun, PandocPreviewSession } from './previewSession';
import type { PandocPreviewArtifact } from './types';

export interface PandocPreviewExportPort {
    previewFile(request: PandocExportRequest, outputPath: string): Promise<PandocExportResult>;
    convertPreviewFile(request: PandocPreviewConversion): Promise<PandocExportResult>;
}

export interface PandocPreviewWorkflowConfig {
    exportManager: PandocPreviewExportPort;
    odtAddon: OdtPreviewAddonSettings;
    session: PandocPreviewSession;
}

export interface PandocPreviewRequest {
    request: PandocExportRequest;
    to: string;
    /** Of the file which the export would write. */
    extension: string;
}

export interface PandocPreviewResult {
    /** What is shown now. */
    artifact?: PandocPreviewArtifact;
    error?: string;
}

/** Exports to a temporary file and shows it. */
export class PandocPreviewWorkflowService {
    private readonly config: PandocPreviewWorkflowConfig;

    constructor(config: PandocPreviewWorkflowConfig) {
        this.config = config;
    }

    /** The result is empty if another refresh or the clean-up came in between. */
    async refresh(
        request: PandocPreviewRequest,
        renderer: PandocPreviewRendererPort
    ): Promise<PandocPreviewResult> {
        const { exportManager, session } = this.config;
        const run = await session.beginRun(request.extension);
        const result = await exportManager.previewFile(request.request, run.outputPath);

        if (await session.removeIfStale(run)) return {};
        if (!result.ok || !result.outputPath) {
            return { error: result.error ?? 'Pandoc preview failed.' };
        }

        return {
            artifact: await this.showOutput(request, run, result.outputPath, renderer)
        };
    }

    cleanup(): Promise<void> {
        return this.config.session.cleanup();
    }

    private async showOutput(
        { to, extension }: PandocPreviewRequest,
        run: PandocPreviewRun,
        outputPath: string,
        renderer: PandocPreviewRendererPort
    ): Promise<PandocPreviewArtifact | undefined> {
        const { exportManager, odtAddon, session } = this.config;

        for (const stage of selectPreviewFormat(to, extension).stages) {
            if (!session.isCurrentRun(run)) return undefined;
            const artifact = await stage.createArtifact({
                run,
                outputPath,
                odtAddon,
                session,
                convertFile: conversion => exportManager.convertPreviewFile(conversion)
            });
            if (!session.isCurrentRun(run)) return undefined;
            if (!artifact) continue;

            try {
                await renderer.render(artifact);
                return artifact;
            } catch (error) {
                if (!stage.continueOnRenderError) throw error;
            }
        }

        return undefined;
    }
}
