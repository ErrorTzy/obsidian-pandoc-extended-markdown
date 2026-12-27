import { loadPdfJs } from 'obsidian';

import { applyPageSize } from './shared/pageStyle';
import { PreviewPager } from './shared/previewPager';
import type { PreviewRenderRequest } from './types';

/** What the preview calls of PDF.js. Obsidian chooses the version, so this is only what versions 2 to 6 share. */
interface PdfJs {
    getDocument(source: { data: Uint8Array }): {
        promise: Promise<PdfDocument>;
        destroy(): Promise<unknown>;
    };
}

interface PdfDocument {
    numPages: number;
    getPage(pageNumber: number): Promise<PdfPage>;
}

interface PdfPage {
    getViewport(options: { scale: number }): PdfViewport;
    /** `canvasContext` and not `canvas`, which only PDF.js 5.4 and newer know. */
    render(options: {
        canvasContext: CanvasRenderingContext2D;
        viewport: PdfViewport;
        transform?: number[];
    }): PdfRenderTask;
}

interface PdfViewport {
    width: number;
    height: number;
}

interface PdfRenderTask {
    promise: Promise<unknown>;
    cancel(): void;
}

/** CSS pixels for a point of the PDF file. */
const PAGE_SCALE = 1.35;
/** The name of the error with which PDF.js ends a draw that `cancel()` stopped. */
const CANCELLED = 'RenderingCancelledException';

export async function renderPdfPreview(request: PreviewRenderRequest): Promise<void> {
    // The PDF.js of Obsidian, which has a worker. A copy in the plugin would have to put its own worker
    // into `globalThis.pdfjsWorker`, where the PDF viewer of Obsidian finds it too, and then opens no file.
    const pdfjs = await loadPdfJs() as PdfJs;
    const data = await request.readBinary(request.artifact.filePath);
    const loading = pdfjs.getDocument({ data });
    let drawing: PdfRenderTask | undefined;
    // Ends the worker of this file, and takes its fonts out of `document.fonts`.
    request.onDispose(() => {
        drawing?.cancel();
        void loading.destroy();
    });
    const pdf = await loading.promise;
    const pager = new PreviewPager(request, {
        onPageChange: pageIndex => {
            void renderPage(pageIndex);
        }
    });
    const renderPage = async (pageIndex: number) => {
        drawing?.cancel();
        drawing = undefined;
        const page = await pdf.getPage(pageIndex + 1);
        // Meanwhile the user may have gone to another page.
        if (pageIndex !== pager.currentPageIndex) return;

        const viewport = page.getViewport({ scale: PAGE_SCALE });
        const pageSize = { widthPx: viewport.width, heightPx: viewport.height };
        pager.stage.empty();
        const canvas = pager.stage.createEl('canvas', { cls: 'pem-pandoc-pdf-page' });
        applyPageSize(canvas, pageSize);
        pager.setPageSize(pageSize);
        drawing = drawPage(page, canvas, viewport);
    };
    pager.setPageCount(pdf.numPages);

    await renderPage(0);
}

/** Starts to draw `page` with the pixels of the screen, and does not wait for it. */
function drawPage(page: PdfPage, canvas: HTMLCanvasElement, viewport: PdfViewport): PdfRenderTask | undefined {
    const canvasContext = canvas.getContext('2d');
    if (!canvasContext) return undefined;

    const outputScale = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    const task = page.render({
        canvasContext,
        viewport,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined
    });
    task.promise.catch((error: unknown) => {
        if (error instanceof Error && error.name === CANCELLED) return;
        console.error('PDF preview page render failed', error);
    });

    return task;
}
