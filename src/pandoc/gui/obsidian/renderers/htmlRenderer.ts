import { createFlowPreview } from './shared/flowPreview';
import type { PreviewRenderRequest } from './types';

export async function renderHtmlPreview({ container, artifact, readText }: PreviewRenderRequest): Promise<void> {
    const viewport = createFlowPreview(container, artifact.notice);
    const iframe = viewport.createEl('iframe', {
        cls: 'pem-pandoc-preview-frame pem-pandoc-flow-preview-frame',
        attr: {
            sandbox: '',
            title: 'Pandoc export preview'
        }
    });
    const html = await readText(artifact.filePath);
    // At the end of the file, it comes after the styles of the file.
    iframe.srcdoc = artifact.css ? `${html}\n<style>${artifact.css}</style>` : html;
}
