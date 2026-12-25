import { applyPageSize } from './shared/pageStyle';
import { PreviewPager } from './shared/previewPager';
import type { PreviewRenderRequest } from './types';

export async function renderPdfPreview(request: PreviewRenderRequest): Promise<void> {
    // Puts the worker into a global, where PDF.js finds it. Otherwise it would load it from a URL.
    await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const data = await request.readBinary(request.artifact.filePath);
    const pdf = await pdfjs.getDocument({ data }).promise;
    const pager = new PreviewPager(request, {
        onPageChange: pageIndex => {
            void renderPage(pageIndex);
        }
    });
    const renderPage = async (pageIndex: number) => {
        const page = await pdf.getPage(pageIndex + 1);
        // Meanwhile the user may have gone to another page.
        if (pageIndex !== pager.currentPageIndex) return;

        const viewport = page.getViewport({ scale: 1.35 });
        const pageSize = { widthPx: viewport.width, heightPx: viewport.height };
        const outputScale = window.devicePixelRatio || 1;
        pager.stage.empty();
        const canvas = pager.stage.createEl('canvas', { cls: 'pem-pandoc-pdf-page' });
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        applyPageSize(canvas, pageSize);
        pager.setPageSize(pageSize);
        void page.render({
            canvas,
            viewport,
            transform: outputScale !== 1 ?
                [outputScale, 0, 0, outputScale, 0, 0] :
                undefined
        }).promise.catch(error => {
            // PDF.js can leave the render promise unsettled in embedded Electron contexts.
            console.error('PDF preview page render failed', error);
        });
    };
    pager.setPageCount(pdf.numPages);

    await renderPage(0);
}
