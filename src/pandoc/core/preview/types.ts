import type { PandocExportResult, PandocPreviewConversion } from '../export/types';
import type { PandocPreviewSession } from './previewSession';

/** Each id has a renderer in `gui/obsidian/renderers`. */
export type PandocPreviewRendererId =
    'html' |
    'text' |
    'pdf' |
    'docx' |
    'epub' |
    'pptx' |
    'odt-webodf' |
    'unsupported';

/** A file to show, and who shows it. */
export interface PandocPreviewArtifact {
    rendererId: PandocPreviewRendererId;
    filePath: string;
    /** Shown above the preview. */
    notice?: string;
    /** Changes how an HTML file looks in the preview. */
    css?: string;
    /** The script of the WebODF add-on, for ODT files. */
    webOdfPath?: string;
}

export interface PandocPreviewFormat {
    /** Output formats of Pandoc. */
    formats: string[];
    /** Files of other output formats, like those of a custom writer, are recognized by these. */
    extensions: string[];
    /** Ways to show the file. If one has no artifact or cannot be rendered, the next one is used. */
    stages: PandocPreviewStage[];
}

export interface PandocPreviewStage {
    continueOnRenderError?: boolean;
    createArtifact(request: PandocPreviewStageRequest): Promise<PandocPreviewArtifact | undefined>;
}

export interface PandocPreviewStageRequest {
    /** The file which Pandoc wrote for the preview. */
    outputPath: string;
    /** The script of the WebODF add-on, if it can be used. */
    webOdfPath?: string;
    session: PandocPreviewSession;
    convertFile: (conversion: PandocPreviewConversion) => Promise<PandocExportResult>;
}
