import { describe, expect, it, jest } from '@jest/globals';

import { PandocPreviewSession } from '../../../src/pandoc/core/preview/previewSession';
import { PandocPreviewWorkflowService } from '../../../src/pandoc/core/preview/previewWorkflow';
import type {
    PandocExportResult,
    PandocPreviewConversion
} from '../../../src/pandoc/core/export/types';
import type { PandocPreviewRequest } from '../../../src/pandoc/core/preview/previewWorkflow';
import type { PandocPreviewArtifact } from '../../../src/pandoc/core/preview/types';

describe('PandocPreviewWorkflowService', () => {
    it('exports to a temporary file, shows it, and removes it in the end', async () => {
        const { workflow, renderer, removed } = createWorkflow();

        await expect(workflow.refresh(requestFor('html', '.html'))).resolves.toEqual({ status: 'ready' });
        expect(renderer.render.mock.calls).toEqual([[{ rendererId: 'html', filePath: '/tmp/preview-1.html' }]]);
        expect(removed).toEqual([]);

        await workflow.cleanup();

        expect(removed).toEqual(['/tmp/preview-1.html']);
    });

    it('reports a failed export', async () => {
        const { workflow, renderer } = createWorkflow({
            previewFile: async () => ({ ok: false, error: 'Unknown option --wrong.' })
        });

        expect(await workflow.refresh(requestFor('html', '.html')))
            .toEqual({ status: 'failed', error: 'Unknown option --wrong.' });
        expect(renderer.render).not.toHaveBeenCalled();
    });

    it('drops a preview which was overtaken by the next one', async () => {
        let finishFirst: () => void = () => undefined;
        const first = new Promise<void>(resolve => {
            finishFirst = resolve;
        });
        const { workflow, renderer, removed } = createWorkflow({
            previewFile: async (_, outputPath) => {
                if (outputPath.includes('-1')) await first;
                return { ok: true, outputPath };
            }
        });

        const stale = workflow.refresh(requestFor('html', '.html'));
        const current = workflow.refresh(requestFor('html', '.html'));
        await current;
        finishFirst();

        expect(await stale).toEqual({ status: 'superseded' });
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(removed).toEqual(['/tmp/preview-1.html']);
    });

    it('ends a conversion whose preview is no longer needed', async () => {
        const { workflow, renderer } = createWorkflow({
            convertPreviewFile: (_, signal) => new Promise(resolve => {
                signal.addEventListener('abort', () => resolve({ ok: false, error: 'Cancelled.' }));
                void workflow.cleanup();
            })
        });

        await expect(workflow.refresh(requestFor('odt', '.odt'))).resolves.toEqual({ status: 'superseded' });
        expect(renderer.render).not.toHaveBeenCalled();
    });

    it('shows ODT as HTML without the add-on', async () => {
        const conversions: PandocPreviewConversion[] = [];
        const { workflow, renderer } = createWorkflow({
            convertPreviewFile: async conversion => {
                conversions.push(conversion);
                return { ok: true, outputPath: conversion.outputPath };
            }
        });

        await workflow.refresh(requestFor('odt', '.odt'));

        expect(renderer.render.mock.calls).toEqual([[{
            rendererId: 'html',
            filePath: '/tmp/preview-2.html',
            notice: 'This preview is a fallback. Download odt support in plugin settings for the recommended renderer.'
        }]]);
        expect(conversions).toEqual([{
            inputPath: '/tmp/preview-1.odt',
            outputPath: '/tmp/preview-2.html',
            to: 'html',
            extraArgs: ['--standalone', '--embed-resources']
        }]);
    });

    it('shows ODT as HTML if the add-on fails', async () => {
        const { workflow, renderer } = createWorkflow({ webOdfPath: '/addons/webodf.js' });
        renderer.render.mockRejectedValueOnce(new Error('WebODF failed'));

        await workflow.refresh(requestFor('odt', '.odt'));

        expect(renderer.render.mock.calls.map(([artifact]) => [artifact.rendererId, artifact.filePath])).toEqual([
            ['odt-webodf', '/tmp/preview-1.odt'],
            ['html', '/tmp/preview-2.html']
        ]);
    });

    it('reports a renderer which fails without an alternative', async () => {
        const { workflow, renderer } = createWorkflow();
        renderer.render.mockRejectedValueOnce(new Error('Broken file'));

        await expect(workflow.refresh(requestFor('docx', '.docx'))).rejects.toThrow('Broken file');
    });
});

function requestFor(to: string, extension: string): PandocPreviewRequest {
    return {
        request: {
            currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
            outputFolder: '/exports',
            profile: { id: 'test', name: 'Test', type: 'pandoc', to, extension }
        },
        to,
        extension
    };
}

function createWorkflow({
    webOdfPath = undefined as string | undefined,
    previewFile = async (_: unknown, outputPath: string, _signal: AbortSignal): Promise<PandocExportResult> => ({ ok: true, outputPath }),
    convertPreviewFile = async ({ outputPath }: PandocPreviewConversion, _signal: AbortSignal): Promise<PandocExportResult> =>
        ({ ok: true, outputPath })
} = {}) {
    const removed: string[] = [];
    let tempFileCount = 0;
    const renderer = { render: jest.fn(async (_artifact: PandocPreviewArtifact) => undefined as void) };
    const workflow = new PandocPreviewWorkflowService({
        exportManager: { previewFile, convertPreviewFile },
        webOdfPath,
        renderer,
        session: new PandocPreviewSession({
            makeTempPath: async extension => {
                tempFileCount += 1;
                return `/tmp/preview-${tempFileCount}${extension}`;
            },
            remove: async path => {
                removed.push(path);
            }
        })
    });

    return { workflow, renderer, removed };
}
