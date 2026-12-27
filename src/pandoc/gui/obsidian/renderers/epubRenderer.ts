import { epubToHtml } from './epubDocument';
import { createFlowPreview } from './shared/flowPreview';
import type { PreviewRenderRequest } from './types';

/** Shows the text of an EPUB file without pages, as it has none: each reader lays it out for its own screen. */
export async function renderEpubPreview({ container, artifact, readBinary }: PreviewRenderRequest): Promise<void> {
    const html = epubToHtml(await readBinary(artifact.filePath));
    createFlowPreview(container, artifact.notice).createEl('iframe', {
        cls: 'pem-pandoc-preview-frame pem-pandoc-flow-preview-frame',
        attr: {
            sandbox: '',
            title: 'Pandoc export preview'
        }
    }).srcdoc = html;
}
