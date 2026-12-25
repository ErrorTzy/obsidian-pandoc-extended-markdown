import { showOdtInFrame } from './odtFrame';
import { DEFAULT_ODT_PAGE_SIZE, extractOdtPageSizes, pageSizeAt } from './pageSizes';
import { applyPageSize } from './shared/pageStyle';
import { PreviewPager } from './shared/previewPager';
import type { OdtFramePages } from './odtFrame';
import type { PreviewRenderRequest } from './types';

export async function renderOdtPreview(request: PreviewRenderRequest): Promise<void> {
    const { filePath, webOdfPath } = request.artifact;
    if (!webOdfPath) throw new Error('ODT preview add-on path is missing.');

    const webOdf = { source: await request.readText(webOdfPath), path: webOdfPath };
    const odt = await request.readBinary(filePath);
    const pageSize = pageSizeAt(extractOdtPageSizes(odt), 0, DEFAULT_ODT_PAGE_SIZE);
    let pages: OdtFramePages | undefined;
    const pager = new PreviewPager(request, { onPageChange: pageIndex => pages?.show(pageIndex) });
    const frame = pager.stage.createEl('iframe', {
        cls: 'pem-pandoc-scrollable-page pem-pandoc-odt-preview',
        attr: {
            sandbox: 'allow-scripts allow-same-origin',
            title: 'Odt preview'
        }
    });
    applyPageSize(frame, pageSize);
    pager.setPageSize(pageSize);

    pages = await showOdtInFrame(frame, webOdf, odt, pageSize);
    pager.setPageCount(pages.count);
    pages.show(pager.currentPageIndex);
}
