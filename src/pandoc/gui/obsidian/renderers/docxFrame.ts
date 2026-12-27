import { applyPageSize } from './shared/pageStyle';
import type { DocxPreviewPage } from './docxPagination';

/** The page of a DOCX preview, which shows a part of the document in its frame. */
export interface DocxPageView {
    /** As large as the page. */
    shell: HTMLElement;
    /** The part of the page between its margins. */
    viewport: HTMLElement;
    /** Has the whole document, and is moved so that the viewport shows the part of the page. */
    frame: HTMLIFrameElement;
    /** Where docx-preview puts the document. */
    body: HTMLElement;
}

/** An empty page with a doctype, so that the frame lays out the text by the same rules as the app. */
const FRAME_SOURCE = '<!DOCTYPE html>';
/**
 * What the text took from the app while it was in its document, where the file says nothing else. The
 * frame takes it too, so that its lines and pages break at the same places.
 */
const INHERITED_TEXT_STYLE = ['font-family', 'font-size', 'text-rendering'];

/**
 * Puts a page with a frame for the document onto `stage`. The file decides what is in the document,
 * so it is in a frame which runs no script, and whose styles do not reach the app. `allow-same-origin`
 * lets the preview measure and cut the pages there.
 */
export async function createDocxPageView(
    stage: HTMLElement,
    onDispose: (dispose: () => void) => void
): Promise<DocxPageView> {
    const shell = stage.createDiv({ cls: 'pem-pandoc-docx-page-shell' });
    const viewport = shell.createDiv({ cls: 'pem-pandoc-docx-page-viewport' });
    const frame = stage.ownerDocument.createElement('iframe');
    frame.className = 'pem-pandoc-docx-frame';
    // Before the frame is in the document: a frame keeps the sandbox with which it has loaded.
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('title', 'Pandoc export preview');
    frame.srcdoc = FRAME_SOURCE;
    const loaded = waitForFrame(frame, onDispose);
    viewport.appendChild(frame);
    const frameDocument = await loaded;
    inheritTextStyle(stage, frameDocument);

    return { shell, viewport, frame, body: frameDocument.body };
}

/** Shows `page`. The frame is as large as its document, so that all of it is drawn. */
export function showDocxPage({ shell, viewport, frame, body }: DocxPageView, page: DocxPreviewPage): void {
    const { scrollWidth, scrollHeight } = body.ownerDocument.documentElement;
    const { content, source } = page;

    applyPageSize(shell, page.pageSize);
    viewport.style.left = `${content.left}px`;
    viewport.style.top = `${content.top}px`;
    viewport.style.width = `${content.width}px`;
    viewport.style.height = `${content.height}px`;
    frame.style.width = `${scrollWidth}px`;
    frame.style.height = `${scrollHeight}px`;
    frame.style.transform = `translate(${-source.left}px, ${-source.top}px)`;
}

/** A frame which is taken out of the document never loads, so the end of the preview ends the wait. */
function waitForFrame(frame: HTMLIFrameElement, onDispose: (dispose: () => void) => void): Promise<Document> {
    return new Promise((resolve, reject) => {
        const closed = () => reject(new Error('The preview was closed.'));
        frame.addEventListener('load', () => {
            if (frame.contentDocument) {
                resolve(frame.contentDocument);
            } else {
                closed();
            }
        }, { once: true });
        onDispose(closed);
    });
}

function inheritTextStyle(from: HTMLElement, frameDocument: Document): void {
    const appDocument = from.ownerDocument;
    const style = appDocument.defaultView?.getComputedStyle(from);
    const { body, documentElement } = frameDocument;
    // Words are only hyphenated in a known language.
    documentElement.lang = appDocument.documentElement.lang;
    if (!style) return;

    for (const property of INHERITED_TEXT_STYLE) {
        body.style.setProperty(property, style.getPropertyValue(property));
    }
    // As a factor, as it was inherited in the app: a length would be too small for a heading.
    const lineHeight = Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
    if (Number.isFinite(lineHeight) && lineHeight > 0) body.style.lineHeight = String(lineHeight);
}
