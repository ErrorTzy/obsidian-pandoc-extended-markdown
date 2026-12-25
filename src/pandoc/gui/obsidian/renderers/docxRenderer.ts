import { PreviewPager } from './previewControls';
import { extractDocxPageSizes } from './previewPageMetadata';
import { paginateDocxPreview } from './previewSizing';
import type { DocxPreviewPage } from './previewSizing';
import type { PreviewRenderRequest } from './types';

export async function renderDocxPreview(request: PreviewRenderRequest): Promise<void> {
    const { renderAsync } = await import('docx-preview');
    const data = await request.readBinary(request.artifact.filePath);
    const pageSizes = extractDocxPageSizes(data);
    let pages: DocxPreviewPage[] = [];
    const showPage = (pageIndex: number) => {
        pages.forEach(({ element }, index) => element.classList.toggle('is-hidden', index !== pageIndex));
        if (pages[pageIndex]) pager.setPageSize(pages[pageIndex].pageSize);
    };
    const pager = new PreviewPager(request, { onPageChange: showPage });
    const preview = pager.stage.createDiv({ cls: 'pem-pandoc-docx-preview' });
    await renderAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        preview,
        undefined,
        {
            className: 'pem-pandoc-docx',
            inWrapper: true,
            ignoreWidth: false,
            ignoreHeight: false,
            breakPages: true,
            renderHeaders: true,
            renderFooters: true
        }
    );
    pages = paginateDocxPreview(preview, pageSizes);
    pager.setPageCount(pages.length);
    showPage(pager.currentPageIndex);
}
