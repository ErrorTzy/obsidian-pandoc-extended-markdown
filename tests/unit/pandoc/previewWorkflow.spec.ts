import { describe, expect, it, jest } from '@jest/globals';

import { PandocPreviewSession, PandocPreviewWorkflowService } from '../../../src/pandoc/core';
import type {
    OdtPreviewAddonSettings,
    PandocExportResult,
    PandocPreviewArtifact,
    PandocPreviewConversion,
    PandocPreviewRequest
} from '../../../src/pandoc/core';

const INSTALLED_ADDON: OdtPreviewAddonSettings = {
    enabled: true,
    status: 'installed',
    installPath: '/addons/webodf'
};

describe('PandocPreviewWorkflowService', () => {
    it('exports to a temporary file, shows it, and removes it in the end', async () => {
        const { workflow, renderer, removed } = createWorkflow();

        const result = await workflow.refresh(requestFor('html', '.html'), renderer);

        expect(result.artifact).toEqual({ rendererId: 'html', filePath: '/tmp/preview-1.html' });
        expect(renderer.render.mock.calls).toEqual([[result.artifact]]);
        expect(removed).toEqual([]);

        await workflow.cleanup();

        expect(removed).toEqual(['/tmp/preview-1.html']);
    });

    it('reports a failed export', async () => {
        const { workflow, renderer } = createWorkflow({
            previewFile: async () => ({ ok: false, error: 'Unknown option --wrong.' })
        });

        expect(await workflow.refresh(requestFor('html', '.html'), renderer))
            .toEqual({ error: 'Unknown option --wrong.' });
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

        const stale = workflow.refresh(requestFor('html', '.html'), renderer);
        const current = workflow.refresh(requestFor('html', '.html'), renderer);
        await current;
        finishFirst();

        expect(await stale).toEqual({});
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(removed).toEqual(['/tmp/preview-1.html']);
    });

    it('shows ODT as HTML without the add-on', async () => {
        const conversions: PandocPreviewConversion[] = [];
        const { workflow, renderer } = createWorkflow({
            convertPreviewFile: async conversion => {
                conversions.push(conversion);
                return { ok: true, outputPath: conversion.outputPath };
            }
        });

        const { artifact } = await workflow.refresh(requestFor('odt', '.odt'), renderer);

        expect(artifact).toEqual({
            rendererId: 'html',
            filePath: '/tmp/preview-1.html',
            notice: 'This preview is a fallback. Download odt support in plugin settings for the recommended renderer.'
        });
        expect(conversions).toEqual([{
            inputPath: '/tmp/preview-1.odt',
            outputPath: '/tmp/preview-1.html',
            to: 'html',
            extraArgs: ['--standalone', '--embed-resources']
        }]);
    });

    it('shows ODT as HTML if the add-on fails', async () => {
        const { workflow, renderer } = createWorkflow({ odtAddon: INSTALLED_ADDON });
        renderer.render.mockRejectedValueOnce(new Error('WebODF failed'));

        await workflow.refresh(requestFor('odt', '.odt'), renderer);

        expect(renderer.render.mock.calls.map(([artifact]) => [artifact.rendererId, artifact.filePath])).toEqual([
            ['odt-webodf', '/tmp/preview-1.odt'],
            ['html', '/tmp/preview-1.html']
        ]);
    });

    it('reports a renderer which fails without an alternative', async () => {
        const { workflow, renderer } = createWorkflow();
        renderer.render.mockRejectedValueOnce(new Error('Broken file'));

        await expect(workflow.refresh(requestFor('docx', '.docx'), renderer)).rejects.toThrow('Broken file');
    });
});

function requestFor(to: string, extension: string): PandocPreviewRequest {
    return {
        request: {
            currentFilePath: 'note.md',
            currentFileName: 'note.md',
            currentFileBaseName: 'note',
            profile: { id: 'test', name: 'Test', type: 'pandoc', to, extension }
        },
        to,
        extension
    };
}

function createWorkflow({
    odtAddon = { enabled: false, status: 'not-installed' } as OdtPreviewAddonSettings,
    previewFile = async (_: unknown, outputPath: string): Promise<PandocExportResult> => ({ ok: true, outputPath }),
    convertPreviewFile = async ({ outputPath }: PandocPreviewConversion): Promise<PandocExportResult> =>
        ({ ok: true, outputPath })
} = {}) {
    const removed: string[] = [];
    const workflow = new PandocPreviewWorkflowService({
        exportManager: { previewFile, convertPreviewFile },
        odtAddon,
        session: new PandocPreviewSession({
            makeTempPath: async (extension, runId) => `/tmp/preview-${runId}${extension}`,
            removeFile: async path => {
                removed.push(path);
            }
        })
    });
    const renderer = { render: jest.fn(async (_artifact: PandocPreviewArtifact) => undefined as void) };

    return { workflow, renderer, removed };
}
