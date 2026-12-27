import { dirname, joinPath } from '../utils/pathUtils';
import type { PandocSystemPort } from '../ports';

const PREVIEW_FILES_FOLDER = 'pandoc-preview-files';

export interface PandocPreviewRun {
    outputPath: string;
    /** Is aborted when the preview is no longer needed. */
    signal: AbortSignal;
}

type PreviewFiles = Pick<PandocSystemPort, 'makeTempPath' | 'remove'>;

/** The folder next to the file of a preview, for what its options write besides it. */
export function previewFilesFolder(previewPath: string): string {
    return joinPath(dirname(previewPath), PREVIEW_FILES_FOLDER);
}

/** Stops a preview when the next one begins, and removes the files of all of them. */
export class PandocPreviewSession {
    private readonly files: PreviewFiles;
    private readonly tempFiles = new Set<string>();
    private cancellation = new AbortController();

    constructor(files: PreviewFiles) {
        this.files = files;
    }

    async beginRun(extension: string): Promise<PandocPreviewRun> {
        this.cancellation.abort();
        this.cancellation = new AbortController();
        const { signal } = this.cancellation;

        return { signal, outputPath: await this.createTempFile(extension) };
    }

    async removeIfStale(run: PandocPreviewRun): Promise<boolean> {
        if (!run.signal.aborted) {
            return false;
        }

        await this.removeTempFile(run.outputPath);
        return true;
    }

    async createTempFile(extension: string): Promise<string> {
        const path = await this.files.makeTempPath(extension);
        this.tempFiles.add(path);

        return path;
    }

    async cleanup(): Promise<void> {
        this.cancellation.abort();
        const paths = Array.from(this.tempFiles);
        this.tempFiles.clear();
        // The images of the note can be there, which nobody needs after the dialog.
        const folders = new Set(paths.map(previewFilesFolder));

        await Promise.all([...paths, ...folders].map(path => this.remove(path)));
    }

    private async removeTempFile(path: string): Promise<void> {
        this.tempFiles.delete(path);
        await this.remove(path);
    }

    /**
     * Windows does not remove a file which a program still has open, such as a Pandoc which is just being
     * stopped. The end of a preview must not fail for it: the temporary folder is removed with the plugin.
     */
    private remove(path: string): Promise<void> {
        return this.files.remove(path).catch(() => undefined);
    }
}
