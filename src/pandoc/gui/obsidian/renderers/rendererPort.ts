import { renderDocxPreview } from './docxRenderer';
import { renderEpubPreview } from './epubRenderer';
import { renderHtmlPreview } from './htmlRenderer';
import { renderPdfPreview } from './pdfRenderer';
import { renderPptxPreview } from './pptxRenderer';
import { renderOdtPreview } from './previewOdtRenderer';
import { resetPreviewSizing } from './previewSizing';
import { renderTextPreview, renderUnsupportedPreview } from './textRenderer';
import type {
    PandocPreviewArtifact,
    PandocPreviewRendererId,
    PandocPreviewRendererPort,
    PandocSystemPort
} from '../../../core';
import type { PreviewRenderer } from './types';

const RENDERERS: Record<PandocPreviewRendererId, PreviewRenderer> = {
    html: renderHtmlPreview,
    text: renderTextPreview,
    pdf: renderPdfPreview,
    docx: renderDocxPreview,
    epub: renderEpubPreview,
    pptx: renderPptxPreview,
    'odt-webodf': renderOdtPreview,
    unsupported: renderUnsupportedPreview
};

/** Shows preview files in `container`, one after the other. */
export class ObsidianPandocPreviewRendererPort implements PandocPreviewRendererPort {
    private readonly container: HTMLElement;
    private readonly system: Pick<PandocSystemPort, 'readBinary' | 'readText'>;
    private disposers: Array<() => void> = [];

    constructor(container: HTMLElement, system: Pick<PandocSystemPort, 'readBinary' | 'readText'>) {
        this.container = container;
        this.system = system;
    }

    async render(artifact: PandocPreviewArtifact): Promise<void> {
        this.dispose();
        resetPreviewSizing(this.container);
        this.container.empty();
        this.container.addClass('pem-pandoc-preview-rendered');

        await RENDERERS[artifact.rendererId]({
            container: this.container,
            artifact,
            readText: path => this.system.readText(path),
            readBinary: path => this.system.readBinary(path),
            onDispose: dispose => this.disposers.push(dispose)
        });
    }

    /** Frees what the last preview holds outside its container. */
    dispose(): void {
        this.disposers.forEach(dispose => dispose());
        this.disposers = [];
    }
}
