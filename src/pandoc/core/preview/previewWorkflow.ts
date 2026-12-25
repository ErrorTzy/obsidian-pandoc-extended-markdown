import { selectPreviewFormat } from './previewFormats';
import type {
    OdtPreviewAddonSettings,
    PandocExportRequest,
    PandocExportResult,
    PandocPreviewConversion
} from '../export/types';
import type { PandocPreviewRendererPort } from '../ports';
import type { PandocPreviewRun, PandocPreviewSession } from './previewSession';

export interface PandocPreviewExportPort {
    previewFile(request: PandocExportRequest, outputPath: string): Promise<PandocExportResult>;
    convertPreviewFile(request: PandocPreviewConversion): Promise<PandocExportResult>;
}

export interface PandocPreviewWorkflowConfig {
    exportManager: PandocPreviewExportPort;
    odtAddon: OdtPreviewAddonSettings;
    renderer: PandocPreviewRendererPort;
    session: PandocPreviewSession;
}

export interface PandocPreviewRequest {
    request: PandocExportRequest;
    to: string;
    /** Of the file which the export would write. */
    extension: string;
}

export interface PandocPreviewResult {
    status:
        /** It is shown now. */
        'ready' |
        /** The command has errors. */
        'blocked' |
        /** There is no preview for this kind of preset. */
        'unavailable' |
        'failed' |
        /** Another preview or the end of the dialog came in between. */
        'superseded';
    error?: string;
}

/** Exports to a temporary file and shows it. */
export class PandocPreviewWorkflowService {
    private readonly config: PandocPreviewWorkflowConfig;

    constructor(config: PandocPreviewWorkflowConfig) {
        this.config = config;
    }

    async refresh(request: PandocPreviewRequest): Promise<PandocPreviewResult> {
        const { exportManager, session } = this.config;
        const run = await session.beginRun(request.extension);
        const result = await exportManager.previewFile(request.request, run.outputPath);

        if (await session.removeIfStale(run)) return { status: 'superseded' };
        if (!result.ok) return { status: 'failed', error: result.error };

        return this.showOutput(request, run);
    }

    cleanup(): Promise<void> {
        return this.config.session.cleanup();
    }

    private async showOutput(
        { to, extension }: PandocPreviewRequest,
        run: PandocPreviewRun
    ): Promise<PandocPreviewResult> {
        const { exportManager, odtAddon, renderer, session } = this.config;

        for (const stage of selectPreviewFormat(to, extension).stages) {
            if (!session.isCurrentRun(run)) break;
            const artifact = await stage.createArtifact({
                outputPath: run.outputPath,
                odtAddon,
                session,
                convertFile: conversion => exportManager.convertPreviewFile(conversion)
            });
            if (!session.isCurrentRun(run)) break;
            if (!artifact) continue;

            try {
                await renderer.render(artifact);
                return { status: 'ready' };
            } catch (error) {
                if (!stage.continueOnRenderError) throw error;
            }
        }

        return { status: 'superseded' };
    }
}
