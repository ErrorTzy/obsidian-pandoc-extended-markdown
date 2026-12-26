import { selectPreviewFormat } from './previewFormats';
import type {
    PandocExportRequest,
    PandocExportResult,
    PandocPreviewConversion
} from '../export/types';
import type { PandocPreviewRendererPort } from '../ports';
import type { PandocProblem } from '../problems/types';
import type { PandocPreviewRun, PandocPreviewSession } from './previewSession';

export interface PandocPreviewExportPort {
    previewFile(
        request: PandocExportRequest,
        outputPath: string,
        signal: AbortSignal
    ): Promise<PandocExportResult>;
    convertPreviewFile(request: PandocPreviewConversion, signal: AbortSignal): Promise<PandocExportResult>;
}

export interface PandocPreviewWorkflowConfig {
    exportManager: PandocPreviewExportPort;
    /** The script of the WebODF add-on, if it can be used. */
    webOdfPath?: string;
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
        /** The user, another preview or the end of the dialog has stopped it. */
        'superseded';
    error?: string;
    /** Explains `error`, or what the shown file lacks. */
    problem?: PandocProblem;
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
        const result = await exportManager.previewFile(request.request, run.outputPath, run.signal);

        if (await session.removeIfStale(run)) return { status: 'superseded' };
        if (!result.ok) return { status: 'failed', error: result.error, problem: result.problem };

        try {
            return { ...await this.showOutput(request, run), problem: result.problem };
        } catch (error) {
            // The end of a preview also makes its conversion fail.
            if (run.signal.aborted) return { status: 'superseded' };
            throw error;
        }
    }

    /** Stops the preview which runs, and removes the files of all. */
    cleanup(): Promise<void> {
        return this.config.session.cleanup();
    }

    private async showOutput(
        { to, extension }: PandocPreviewRequest,
        run: PandocPreviewRun
    ): Promise<PandocPreviewResult> {
        const { exportManager, renderer, session, webOdfPath } = this.config;

        for (const stage of selectPreviewFormat(to, extension).stages) {
            if (run.signal.aborted) break;
            const artifact = await stage.createArtifact({
                outputPath: run.outputPath,
                webOdfPath,
                session,
                convertFile: conversion => exportManager.convertPreviewFile(conversion, run.signal)
            });
            if (run.signal.aborted) break;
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
