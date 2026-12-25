import type { PandocPreviewArtifact } from '../../../core';

export interface PreviewRenderRequest {
    container: HTMLElement;
    artifact: PandocPreviewArtifact;
    readText: (path: string) => Promise<string>;
    readBinary: (path: string) => Promise<Uint8Array>;
    /** Registers what has to be freed when the preview is replaced or closed. */
    onDispose: (dispose: () => void) => void;
}

export type PreviewRenderer = (request: PreviewRenderRequest) => Promise<void>;
