import type { PandocPreviewArtifact, PandocPreviewFormat, PandocPreviewStageRequest } from './types';

/** The extension of the file does not have to tell Pandoc what it is. */
const FROM_ODT = ['--from', 'odt'];

/**
 * No renderer shows ODT files. So Pandoc makes a DOCX file of the ODT file for the pages, or else
 * a web page.
 */
export const ODT_PREVIEW: PandocPreviewFormat = {
    formats: ['odt'],
    extensions: ['.odt'],
    stages: [
        { continueOnRenderError: true, createArtifact: convertToDocx },
        { createArtifact: convertToHtml }
    ]
};

async function convertToDocx(
    { outputPath, session, convertFile }: PandocPreviewStageRequest
): Promise<PandocPreviewArtifact | undefined> {
    const docxPath = await session.createTempFile('.docx');
    const result = await convertFile({ inputPath: outputPath, outputPath: docxPath, to: 'docx', extraArgs: FROM_ODT });
    if (!result.ok) return undefined;

    return {
        rendererId: 'docx',
        filePath: docxPath,
        notice: 'LibreOffice can break lines and pages at other places.'
    };
}

async function convertToHtml(
    { outputPath, session, convertFile }: PandocPreviewStageRequest
): Promise<PandocPreviewArtifact> {
    const htmlPath = await session.createTempFile('.html');
    const result = await convertFile({
        inputPath: outputPath,
        outputPath: htmlPath,
        to: 'html',
        extraArgs: [...FROM_ODT, '--standalone', '--embed-resources']
    });
    if (!result.ok) {
        throw new Error(result.error ?? 'Pandoc could not read the ODT file for the preview.');
    }

    return {
        rendererId: 'html',
        filePath: htmlPath,
        notice: 'The pages could not be shown. This is the text as a web page.'
    };
}
