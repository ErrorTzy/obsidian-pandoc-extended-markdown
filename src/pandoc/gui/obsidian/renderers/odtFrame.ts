import { webOdfFrameSource } from './odtFrameSource';
import type { WebOdfScript } from './odtFrameSource';
import type { PreviewPageSize } from './previewPageMetadata';

const RENDER_TIMEOUT_MS = 30000;

/** The pages of an ODT file which a frame shows, one at a time. */
export interface OdtFramePages {
    count: number;
    show: (pageIndex: number) => void;
}

/** What the script of the frame sends. */
type FrameMessage =
    | { token: string; type: 'ready'; pageCount: number }
    | { token: string; type: 'error'; message: string };

export function showOdtInFrame(
    frame: HTMLIFrameElement,
    webOdf: WebOdfScript,
    odt: Uint8Array,
    pageSize: PreviewPageSize
): Promise<OdtFramePages> {
    // Tells the messages of this frame from those of the frame which it replaces.
    const token = `pandoc-odt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    // The frame reports to the window around it, which is not `window` in a pop-out window.
    const parentWindow = frame.ownerDocument.defaultView ?? window;

    return new Promise((resolve, reject) => {
        const onMessage = ({ data }: MessageEvent<FrameMessage | undefined>) => {
            if (data?.token !== token) return;
            stopWaiting();
            if (data.type === 'error') {
                reject(new Error(data.message));
                return;
            }
            resolve({
                count: data.pageCount,
                show: pageIndex => frame.contentWindow?.postMessage({ token, type: 'set-page', pageIndex }, '*')
            });
        };
        const timeout = window.setTimeout(() => {
            stopWaiting();
            reject(new Error('WebODF loaded the add-on but did not render the ODT preview.'));
        }, RENDER_TIMEOUT_MS);
        const stopWaiting = () => {
            parentWindow.removeEventListener('message', onMessage);
            window.clearTimeout(timeout);
        };

        parentWindow.addEventListener('message', onMessage);
        frame.srcdoc = webOdfFrameSource(token, webOdf, bytesToBase64(odt), pageSize);
    });
}

function bytesToBase64(content: Uint8Array): string {
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < content.length; index += chunkSize) {
        binary += String.fromCharCode(...content.subarray(index, index + chunkSize));
    }

    return btoa(binary);
}
