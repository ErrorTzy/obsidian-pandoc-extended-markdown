import { createDocxPageView, showDocxPage } from './docxFrame';
import { paginateDocxPreview } from './docxPagination';
import { removeMarkupFromSymbols, removeUnsafeLinks } from './docxSafety';
import { PreviewPager } from './shared/previewPager';
import type { DocxPreviewPage } from './docxPagination';
import type { PreviewRenderRequest } from './types';

export const DOCX_PREVIEW_OPTIONS = {
    className: 'pem-pandoc-docx',
    // The frame has only the pages, so nothing has to be around them.
    inWrapper: false,
    ignoreWidth: false,
    ignoreHeight: false,
    breakPages: true,
    renderHeaders: true,
    renderFooters: true,
    // Else HTML which is in the file is shown in a frame of its own.
    renderAltChunks: false,
    // Else each image and font gets an object URL which nothing frees.
    useBase64URL: true
};

export async function renderDocxPreview(request: PreviewRenderRequest): Promise<void> {
    const { parseAsync, renderDocument } = await import('docx-preview');
    const data = await request.readBinary(request.artifact.filePath);
    let pages: DocxPreviewPage[] = [];
    const showPage = (pageIndex: number) => {
        const page = pages[pageIndex];
        if (!page) return;
        showDocxPage(view, page);
        pager.setPageSize(page.pageSize);
    };
    const pager = new PreviewPager(request, { notice: request.artifact.notice, onPageChange: showPage });
    const view = await createDocxPageView(pager.stage, request.onDispose);

    const parsed: unknown = await parseAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        DOCX_PREVIEW_OPTIONS
    );
    removeMarkupFromSymbols(parsed);
    await renderDocument(parsed, view.body, undefined, DOCX_PREVIEW_OPTIONS);
    removeUnsafeLinks(view.body);

    pages = paginateDocxPreview(view.body);
    pager.setPageCount(pages.length);
    showPage(pager.currentPageIndex);
}
