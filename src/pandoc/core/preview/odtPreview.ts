import type { PandocPreviewFormat, PandocPreviewStageRequest } from './types';

/** Shows an ODT file with the WebODF add-on, or as the HTML which Pandoc makes of it. */
export const ODT_PREVIEW: PandocPreviewFormat = {
    formats: ['odt'],
    extensions: ['.odt'],
    stages: [
        {
            continueOnRenderError: true,
            createArtifact: async ({ outputPath, webOdfPath }) =>
                webOdfPath ? { rendererId: 'odt-webodf', filePath: outputPath, webOdfPath } : undefined
        },
        { createArtifact: convertToHtml }
    ]
};

async function convertToHtml({ outputPath, session, convertFile }: PandocPreviewStageRequest) {
    const htmlPath = await session.createTempFile('.html');
    const result = await convertFile({
        inputPath: outputPath,
        outputPath: htmlPath,
        to: 'html',
        extraArgs: ['--standalone', '--embed-resources']
    });
    if (!result.ok) {
        throw new Error(result.error ?? 'ODT fallback preview failed.');
    }

    return {
        rendererId: 'html' as const,
        filePath: htmlPath,
        notice: 'This preview is a fallback. Download odt support in plugin settings for the recommended renderer.'
    };
}
