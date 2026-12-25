import { createFlowPreview } from './shared/flowPreview';
import type { PreviewRenderRequest } from './types';

export async function renderHtmlPreview({ container, artifact, readText }: PreviewRenderRequest): Promise<void> {
    const viewport = createFlowPreview(container, 'pem-pandoc-html-flow-preview', artifact.notice);
    const iframe = viewport.createEl('iframe', {
        cls: 'pem-pandoc-preview-frame pem-pandoc-flow-preview-frame',
        attr: {
            sandbox: '',
            title: 'Pandoc export preview'
        }
    });
    iframe.srcdoc = await readText(artifact.filePath);
}
