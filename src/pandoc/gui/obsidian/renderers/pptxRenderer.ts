import { PreviewPager } from './previewControls';
import {
    DEFAULT_PPTX_PAGE_SIZE,
    extractPptxPageSize
} from './previewPageMetadata';
import { applyPageSizeStyle } from './shared/pageStyle';
import type { PreviewRenderRequest } from './types';

export async function renderPptxPreview(request: PreviewRenderRequest): Promise<void> {
    const { PPTXViewer } = await import('pptxviewjs');
    const data = await request.readBinary(request.artifact.filePath);
    const pageSize = extractPptxPageSize(data) ?? DEFAULT_PPTX_PAGE_SIZE;
    const viewer = new PPTXViewer({
        slideSizeMode: 'fit',
        autoRenderFirstSlide: false
    });
    await viewer.loadFile(data);

    const pager = new PreviewPager(request, {
        pageLabel: 'Slide',
        onPageChange: slideIndex => {
            void renderSlide(slideIndex);
        }
    });
    const renderSlide = async (slideIndex: number) => {
        pager.stage.empty();
        const shell = pager.stage.createDiv({ cls: 'pem-pandoc-pptx-page-shell' });
        applyPageSizeStyle(shell, pageSize);
        const canvas = shell.createEl('canvas', { cls: 'pem-pandoc-pptx-canvas' });
        applyPageSizeStyle(canvas, pageSize);
        canvas.style.width = `${pageSize.widthPx}px`;
        canvas.style.height = `${pageSize.heightPx}px`;
        await viewer.render(canvas, { quality: 'high', slideIndex });
    };
    pager.setPageCount(viewer.getSlideCount());
    pager.setPageSize(pageSize);

    await renderSlide(0);
}
