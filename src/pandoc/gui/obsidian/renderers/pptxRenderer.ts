import { DEFAULT_PPTX_PAGE_SIZE, extractPptxPageSize } from './pageSizes';
import { applyPageSize } from './shared/pageStyle';
import { PreviewPager } from './shared/previewPager';
import type { PreviewRenderRequest } from './types';

export async function renderPptxPreview(request: PreviewRenderRequest): Promise<void> {
    const { PPTXViewer } = await loadPptxViewer();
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
        applyPageSize(shell, pageSize);
        const canvas = shell.createEl('canvas', { cls: 'pem-pandoc-pptx-canvas' });
        applyPageSize(canvas, pageSize);
        await viewer.render(canvas, { quality: 'high', slideIndex });
    };
    pager.setPageCount(viewer.getSlideCount());
    pager.setPageSize(pageSize);

    await renderSlide(0);
}

/** The library puts a class of its own in place of `FileReader`, which Obsidian and other plugins need. */
export async function loadPptxViewer(): Promise<typeof import('pptxviewjs')> {
    const { FileReader: original } = window;
    try {
        return await import('pptxviewjs');
    } finally {
        window.FileReader = original;
    }
}
