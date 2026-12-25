import { webOdfFrameSource } from './odtFrameSource';
import type { PreviewPageSize } from './previewPageMetadata';

export function renderOdtInWebOdfFrame(
    frame: HTMLIFrameElement,
    script: { source: string; path: string },
    data: Uint8Array,
    pageSize: PreviewPageSize
): Promise<WebOdfFrameReadyMessage> {
    return new Promise((resolve, reject) => {
        let settled = false;
        const token = `pandoc-odt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const fail = (error: Error) => {
            if (settled) return;
            settled = true;
            window.removeEventListener('message', onMessage);
            window.clearTimeout(timeout);
            reject(error);
        };
        const done = (message: WebOdfFrameReadyMessage) => {
            if (settled) return;
            settled = true;
            window.removeEventListener('message', onMessage);
            window.clearTimeout(timeout);
            frame.dataset.pemOdtReady = 'true';
            frame.dataset.pemOdtText = message.text;
            frame.dataset.pemOdtImageCount = String(message.imageCount);
            frame.dataset.pemOdtPageCount = String(message.pageCount);
            resolve(message);
        };
        const timeout = window.setTimeout(() => {
            fail(new Error('WebODF loaded the add-on but did not render the ODT preview.'));
        }, 30000);
        const onMessage = (event: MessageEvent<WebOdfFrameMessage>) => {
            if (!event.data || event.data.token !== token) return;
            if (event.data.type === 'ready') done(event.data);
            if (event.data.type === 'error') fail(new Error(event.data.message));
        };

        window.addEventListener('message', onMessage);
        frame.addEventListener('load', () => {
            pollWebOdfFrameState(frame, token, done, fail);
        }, { once: true });
        frame.addEventListener('error', () => {
            fail(new Error('WebODF iframe failed to load.'));
        }, { once: true });
        frame.srcdoc = webOdfFrameSource(token, script, bytesToBase64(data), pageSize);
    });
}

function pollWebOdfFrameState(
    frame: HTMLIFrameElement,
    token: string,
    done: (message: WebOdfFrameReadyMessage) => void,
    fail: (error: Error) => void,
    attemptsRemaining = 120
): void {
    let message: WebOdfFrameMessage | undefined;
    try {
        const frameWindow = frame.contentWindow as (Window & { __pemOdtPreviewState?: WebOdfFrameMessage }) | null;
        if (!frameWindow) {
            fail(new Error('WebODF iframe window is unavailable.'));
            return;
        }
        message = frameWindow.__pemOdtPreviewState;
    } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
        return;
    }

    if (message?.token === token && message.type === 'ready') {
        done(message);
        return;
    }
    if (message?.token === token && message.type === 'error') {
        fail(new Error(message.message));
        return;
    }
    if (attemptsRemaining <= 0) {
        fail(new Error('WebODF loaded the add-on but did not render the ODT preview.'));
        return;
   }

    window.setTimeout(() => {
        pollWebOdfFrameState(frame, token, done, fail, attemptsRemaining - 1);
    }, 500);
}

function bytesToBase64(content: Uint8Array): string {
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < content.length; index += chunkSize) {
        binary += String.fromCharCode(...content.subarray(index, index + chunkSize));
    }

    return btoa(binary);
}

interface WebOdfFrameBaseMessage {
    token: string;
}

interface WebOdfFrameReadyMessage extends WebOdfFrameBaseMessage {
    type: 'ready';
    imageCount: number;
    pageCount: number;
    text: string;
}

interface WebOdfFrameErrorMessage extends WebOdfFrameBaseMessage {
    type: 'error';
    message: string;
}

interface WebOdfFrameSetPageMessage extends WebOdfFrameBaseMessage {
    type: 'set-page';
    pageIndex: number;
}

type WebOdfFrameMessage = WebOdfFrameReadyMessage | WebOdfFrameErrorMessage | WebOdfFrameSetPageMessage;
