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

        expect(removed).toEqual(['/tmp/preview-1.html', '/tmp/pandoc-preview-files']);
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

    it('shows the pages of an ODT file with the renderer for DOCX files', async () => {
        const conversions: PandocPreviewConversion[] = [];
        const { workflow, renderer } = createWorkflow({
            convertPreviewFile: async conversion => {
                conversions.push(conversion);
                return { ok: true, outputPath: conversion.outputPath };
            }
        });

        await expect(workflow.refresh(requestFor('odt', '.odt'))).resolves.toMatchObject({ status: 'ready' });

        expect(renderer.render.mock.calls).toEqual([[{
            rendererId: 'docx',
            filePath: '/tmp/preview-2.docx',
            notice: 'LibreOffice can break lines and pages at other places.'
        }]]);
        expect(conversions).toEqual([{
            inputPath: '/tmp/preview-1.odt',
            outputPath: '/tmp/preview-2.docx',
            to: 'docx',
            extraArgs: ['--from', 'odt']
        }]);
    });

    it.each([
        ['Pandoc cannot make a DOCX file of it', { failsFor: 'docx', rendered: ['html'] }],
        ['the DOCX file cannot be shown', { failsFor: undefined, rendered: ['docx', 'html'] }]
    ])('shows ODT as HTML if %s', async (_name, { failsFor, rendered }) => {
        const conversions: PandocPreviewConversion[] = [];
        const { workflow, renderer } = createWorkflow({
            convertPreviewFile: async conversion => {
                conversions.push(conversion);
                return conversion.to === failsFor ?
                    { ok: false, error: 'No DOCX.' } :
                    { ok: true, outputPath: conversion.outputPath };
            }
        });
        renderer.render.mockImplementation(async ({ rendererId }) => {
            if (rendererId === 'docx') throw new Error('Broken file');
        });

        await expect(workflow.refresh(requestFor('odt', '.odt'))).resolves.toMatchObject({ status: 'ready' });

        expect(renderer.render.mock.calls.map(([artifact]) => artifact.rendererId)).toEqual(rendered);
        expect(renderer.render.mock.lastCall).toEqual([{
            rendererId: 'html',
            filePath: '/tmp/preview-3.html',
            notice: 'The pages could not be shown. This is the text as a web page.'
        }]);
        expect(conversions[1]).toEqual({
            inputPath: '/tmp/preview-1.odt',
            outputPath: '/tmp/preview-3.html',
            to: 'html',
            extraArgs: ['--from', 'odt', '--standalone', '--embed-resources']
        });
    });

    it('reports an ODT file which Pandoc cannot read', async () => {
        const { workflow } = createWorkflow({
            convertPreviewFile: async () => ({ ok: false, error: 'Not an ODT file.' })
        });

        await expect(workflow.refresh(requestFor('odt', '.odt'))).rejects.toThrow('Not an ODT file.');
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
    previewFile = async (_: unknown, outputPath: string, _signal: AbortSignal): Promise<PandocExportResult> => ({ ok: true, outputPath }),
    convertPreviewFile = async ({ outputPath }: PandocPreviewConversion, _signal: AbortSignal): Promise<PandocExportResult> =>
        ({ ok: true, outputPath })
} = {}) {
    const removed: string[] = [];
    let tempFileCount = 0;
    const renderer = { render: jest.fn(async (_artifact: PandocPreviewArtifact) => undefined as void) };
    const workflow = new PandocPreviewWorkflowService({
        exportManager: { previewFile, convertPreviewFile },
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
