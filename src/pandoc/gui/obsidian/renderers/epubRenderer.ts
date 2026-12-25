import { LETTER_PAGE_SIZE } from './pageSizes';
import { applyPageSize } from './shared/pageStyle';
import { PreviewPager } from './shared/previewPager';
import type { PreviewRenderRequest } from './types';

interface EpubFactory {
    (data: ArrayBuffer): EpubBook;
}

interface EpubBook {
    ready: Promise<unknown>;
    locations: {
        cfiFromLocation(location: number): string | undefined;
        generate(chars: number): Promise<unknown>;
        length(): number;
    };
    renderTo(element: HTMLElement, options: {
        height: number;
        spread: string;
        width: number;
    }): EpubRendition;
    destroy(): void;
}

interface EpubRendition {
    display(target?: string): Promise<unknown>;
}

export async function renderEpubPreview(request: PreviewRenderRequest): Promise<void> {
    const epub = (await import('epubjs')).default as EpubFactory;
    const data = await request.readBinary(request.artifact.filePath);
    const book = epub(new Uint8Array(data).buffer);
    request.onDispose(() => book.destroy());
    let locationCount = 1;
    let rendition: EpubRendition | undefined;
    const pager = new PreviewPager(request, {
        pageLabel: 'Location',
        onPageChange: pageIndex => {
            if (!rendition) return;
            const cfi = book.locations.cfiFromLocation(Math.min(pageIndex, locationCount - 1));
            if (cfi) void rendition.display(cfi);
        }
    });
    // An EPUB file has no page size.
    const page = pager.stage.createDiv({ cls: 'pem-pandoc-scrollable-page pem-pandoc-epub-viewport' });
    applyPageSize(page, LETTER_PAGE_SIZE);
    pager.setPageSize(LETTER_PAGE_SIZE);
    rendition = book.renderTo(page, {
        width: LETTER_PAGE_SIZE.widthPx,
        height: LETTER_PAGE_SIZE.heightPx,
        spread: 'none'
    });
    await rendition.display();
    await book.ready;
    await book.locations.generate(1000);
    locationCount = Math.max(1, book.locations.length());
    pager.setPageCount(locationCount);
}
