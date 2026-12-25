import type { PandocPreviewArtifact } from '../../../core';

/** Where a preview is shown. */
export interface PreviewArea {
    container: HTMLElement;
    /** Places for the controls of the preview, next to the title. */
    toolbar: { left: HTMLElement; center: HTMLElement };
}

export interface PreviewRenderRequest extends PreviewArea {
    artifact: PandocPreviewArtifact;
    readText: (path: string) => Promise<string>;
    readBinary: (path: string) => Promise<Uint8Array>;
    /** Registers what has to be freed when the preview is replaced or closed. */
    onDispose: (dispose: () => void) => void;
}

export type PreviewRenderer = (request: PreviewRenderRequest) => Promise<void>;
