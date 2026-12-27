import { renderChunkedHtmlPreview } from './chunkedHtmlRenderer';
import { renderDocxPreview } from './docxRenderer';
import { renderEpubPreview } from './epubRenderer';
import { renderHtmlPreview } from './htmlRenderer';
import { renderPdfPreview } from './pdfRenderer';
import { renderPptxPreview } from './pptxRenderer';
import { renderTextPreview, renderUnsupportedPreview } from './textRenderer';
import type {
    PandocPreviewArtifact,
    PandocPreviewRendererId,
    PandocPreviewRendererPort,
    PandocSystemPort
} from '../../../core';
import type { PreviewArea, PreviewRenderer } from './types';

const RENDERERS: Record<PandocPreviewRendererId, PreviewRenderer> = {
    html: renderHtmlPreview,
    chunkedhtml: renderChunkedHtmlPreview,
    text: renderTextPreview,
    pdf: renderPdfPreview,
    docx: renderDocxPreview,
    epub: renderEpubPreview,
    pptx: renderPptxPreview,
    unsupported: renderUnsupportedPreview
};

/** Shows preview files in `area`, one after the other. */
export class ObsidianPandocPreviewRendererPort implements PandocPreviewRendererPort {
    private readonly area: PreviewArea;
    private readonly system: Pick<PandocSystemPort, 'readBinary' | 'readText'>;
    private disposers: Array<() => void> = [];

    constructor(area: PreviewArea, system: Pick<PandocSystemPort, 'readBinary' | 'readText'>) {
        this.area = area;
        this.system = system;
    }

    async render(artifact: PandocPreviewArtifact): Promise<void> {
        const { container, toolbar } = this.area;
        this.dispose();
        [container, toolbar.left, toolbar.center].forEach(element => element.empty());

        await RENDERERS[artifact.rendererId]({
            container,
            toolbar,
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
