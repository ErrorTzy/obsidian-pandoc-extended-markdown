import { describe, expect, it } from '@jest/globals';

import { inferOutputExtension } from '../../../src/pandoc/core/export/outputExtension';
import { selectPreviewFormat } from '../../../src/pandoc/core/preview/previewFormats';
import { SLIDE_LIST_CSS } from '../../../src/pandoc/core/preview/slideList';
import { PandocPreviewSession } from '../../../src/pandoc/core/preview/previewSession';
import type { PandocPreviewArtifact } from '../../../src/pandoc/core/preview/types';
import { BUNDLED_CATALOG } from './catalogFixture';

const WEBODF_PATH = '/addons/webodf.js';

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
        const artifact = await firstArtifact(format, inferOutputExtension(format), WEBODF_PATH);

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

    it('shows the first page of chunked HTML', async () => {
        expect(await firstArtifact('chunkedhtml', '.html')).toEqual({
            rendererId: 'html',
            filePath: '/tmp/preview/index.html',
            notice: 'Showing the generated index.html entry page.'
        });
    });

    it('uses the ODT add-on only if there is one', async () => {
        expect(await firstArtifact('odt', '.odt', WEBODF_PATH)).toEqual({
            rendererId: 'odt-webodf',
            filePath: '/tmp/preview',
            webOdfPath: WEBODF_PATH
        });
        expect(await firstArtifact('odt', '.odt')).toBeUndefined();
    });
});

function firstArtifact(
    to: string,
    extension: string,
    webOdfPath?: string
): Promise<PandocPreviewArtifact | undefined> {
    return selectPreviewFormat(to, extension).stages[0].createArtifact({
        outputPath: '/tmp/preview',
        webOdfPath,
        session: new PandocPreviewSession({ makeTempPath: async () => '', remove: async () => undefined }),
        convertFile: async () => ({ ok: false })
    });
}
