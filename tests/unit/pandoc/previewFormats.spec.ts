import { describe, expect, it } from '@jest/globals';

import { inferOutputExtension } from '../../../src/pandoc/core/export/outputExtension';
import { selectPreviewFormat } from '../../../src/pandoc/core/preview/previewFormats';
import { PandocPreviewSession } from '../../../src/pandoc/core/preview/previewSession';
import type { OdtPreviewAddonSettings } from '../../../src/pandoc/core/export/types';
import type { PandocPreviewArtifact } from '../../../src/pandoc/core/preview/types';
import { BUNDLED_CATALOG } from './catalogFixture';

const INSTALLED_ADDON: OdtPreviewAddonSettings = {
    enabled: true,
    status: 'installed',
    version: '0.5.9',
    installPath: '/addons/webodf'
};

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
        const artifact = await firstArtifact(format, inferOutputExtension(format), INSTALLED_ADDON);

        expect(artifact?.rendererId).not.toBe('unsupported');
    });

    it('shows the first page of chunked HTML', async () => {
        expect(await firstArtifact('chunkedhtml', '.html')).toEqual({
            rendererId: 'html',
            filePath: '/tmp/preview/index.html',
            notice: 'Showing the generated index.html entry page.'
        });
    });

    it('uses the ODT add-on only if it is installed and enabled', async () => {
        expect(await firstArtifact('odt', '.odt', INSTALLED_ADDON)).toEqual({
            rendererId: 'odt-webodf',
            filePath: '/tmp/preview',
            addonInstallPath: '/addons/webodf',
            addonVersion: '0.5.9'
        });
        expect(await firstArtifact('odt', '.odt', { ...INSTALLED_ADDON, enabled: false })).toBeUndefined();
        expect(await firstArtifact('odt', '.odt', { ...INSTALLED_ADDON, status: 'failed' })).toBeUndefined();
    });
});

function firstArtifact(
    to: string,
    extension: string,
    odtAddon: OdtPreviewAddonSettings = { enabled: false, status: 'not-installed' }
): Promise<PandocPreviewArtifact | undefined> {
    return selectPreviewFormat(to, extension).stages[0].createArtifact({
        outputPath: '/tmp/preview',
        odtAddon,
        session: new PandocPreviewSession({ makeTempPath: async () => '', remove: async () => undefined }),
        convertFile: async () => ({ ok: false })
    });
}
