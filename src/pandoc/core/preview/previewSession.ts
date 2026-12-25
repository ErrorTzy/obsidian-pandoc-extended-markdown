import type { PandocSystemPort } from '../ports';

export interface PandocPreviewRun {
    outputPath: string;
    /** Is aborted when the preview is no longer needed. */
    signal: AbortSignal;
}

type PreviewFiles = Pick<PandocSystemPort, 'makeTempPath' | 'remove'>;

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

        await Promise.all(paths.map(path => this.files.remove(path)));
    }

    private async removeTempFile(path: string): Promise<void> {
        this.tempFiles.delete(path);
        await this.files.remove(path);
    }
}
