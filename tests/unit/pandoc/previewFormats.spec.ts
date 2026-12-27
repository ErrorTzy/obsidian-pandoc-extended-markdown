import { describe, expect, it } from '@jest/globals';

import { inferOutputExtension } from '../../../src/pandoc/core/export/outputExtension';
import { selectPreviewFormat } from '../../../src/pandoc/core/preview/previewFormats';
import { SLIDE_LIST_CSS } from '../../../src/pandoc/core/preview/slideList';
import { PandocPreviewSession } from '../../../src/pandoc/core/preview/previewSession';
import type { PandocPreviewConversion } from '../../../src/pandoc/core/export/types';
import type { PandocPreviewArtifact, PandocPreviewStageRequest } from '../../../src/pandoc/core/preview/types';
import { BUNDLED_CATALOG } from './catalogFixture';

describe('preview formats', () => {
    it.each([
        ['html', '.html', 'html'],
        ['revealjs', '.html', 'html'],
        ['latex', '.tex', 'text'],
        ['commonmark_x', '.md', 'text'],
        ['opendocument', '.fodt', 'text'],
        ['pdf', '.pdf', 'pdf'],
        ['docx+native_numbering', '.docx', 'docx'],
        ['epub3', '.epub', 'epub'],
        ['pptx', '.pptx', 'pptx'],
        // Pandoc goes by the extension only for PDF.
        ['beamer', '.pdf', 'pdf'],
        ['html', '.PDF', 'pdf'],
        ['html', '.docx', 'html'],
        ['docx', '.html', 'docx'],
        // A custom writer
        ['writer.lua', '.html', 'html'],
        ['writer.lua', '.txt', 'text'],
        ['writer.lua', '.bin', 'unsupported']
    ])('shows %s in a %s file as %s', async (to, extension, rendererId) => {
        expect((await firstArtifact(to, extension))?.rendererId).toBe(rendererId);
    });

    it.each(BUNDLED_CATALOG.outputFormats)('can show %s', async format => {
        const artifact = await firstArtifact(format, inferOutputExtension(format));

        expect(artifact?.rendererId).not.toBe('unsupported');
    });

    it('lists the slides of reveal.js, which would be hidden without its script', async () => {
        expect(await firstArtifact('revealjs', '.html')).toEqual({
            rendererId: 'html',
            filePath: '/tmp/preview',
            notice: 'All slides, one below the other. A browser shows them one at a time.',
            css: SLIDE_LIST_CSS
        });
    });

    it('shows the pages of chunked HTML, which Pandoc writes as an archive if the file has an extension', async () => {
        expect(await firstArtifact('chunkedhtml', '.html', undefined, '/tmp/pre.view/preview.html')).toEqual({
            rendererId: 'chunkedhtml',
            filePath: '/tmp/pre.view/preview.html',
            notice: 'All pages, one below the other. A browser shows them one at a time.'
        });
    });

    it('shows the first page of chunked HTML which Pandoc writes into a folder', async () => {
        expect(await firstArtifact('chunkedhtml', '', undefined, '/tmp/pre.view/preview')).toEqual({
            rendererId: 'html',
            filePath: '/tmp/pre.view/preview/index.html',
            notice: 'This is index.html, the first page.'
        });
    });

    it('shows the pages of an ODT file as the DOCX file which Pandoc makes of it', async () => {
        const conversions: PandocPreviewConversion[] = [];

        expect(await firstArtifact('odt', '.odt', async conversion => {
            conversions.push(conversion);
            return { ok: true };
        })).toEqual({
            rendererId: 'docx',
            filePath: '/tmp/converted.docx',
            notice: 'LibreOffice can break lines and pages at other places.'
        });
        expect(conversions).toEqual([{
            inputPath: '/tmp/preview',
            outputPath: '/tmp/converted.docx',
            to: 'docx',
            extraArgs: ['--from', 'odt']
        }]);
    });

    it('goes on with the next way to show an ODT file if Pandoc cannot make a DOCX file of it', async () => {
        expect(await firstArtifact('odt', '.odt')).toBeUndefined();
    });
});

function firstArtifact(
    to: string,
    extension: string,
    convertFile: PandocPreviewStageRequest['convertFile'] = async () => ({ ok: false }),
    outputPath = '/tmp/preview'
): Promise<PandocPreviewArtifact | undefined> {
    return selectPreviewFormat(to, extension).stages[0].createArtifact({
        outputPath,
        session: new PandocPreviewSession({
            makeTempPath: async fileExtension => `/tmp/converted${fileExtension}`,
            remove: async () => undefined
        }),
        convertFile
    });
}
