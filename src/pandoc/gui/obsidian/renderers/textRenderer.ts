import { createFlowPreview } from './shared/flowPreview';
import type { PreviewRenderRequest } from './types';

export async function renderTextPreview({ container, artifact, readText }: PreviewRenderRequest): Promise<void> {
    const text = await readText(artifact.filePath);
    createFlowPreview(container, 'pem-pandoc-text-flow-preview')
        .createEl('pre', { cls: 'pem-pandoc-preview-text pem-pandoc-flow-preview-text' })
        .createEl('code')
        .setText(text);
}

export async function renderUnsupportedPreview({ container }: PreviewRenderRequest): Promise<void> {
    container.createEl('p', {
        cls: 'pem-pandoc-preview-message',
        text: 'Preview unavailable. Export still works; use an external app to inspect this format.'
    });
}
