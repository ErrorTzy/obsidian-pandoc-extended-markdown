import type { PandocSystemPort } from '../ports';

export interface PandocPreviewRun {
    id: number;
    outputPath: string;
}

type PreviewFiles = Pick<PandocSystemPort, 'makeTempPath' | 'remove'>;

/** Knows which preview is the newest one, and removes the files of all of them. */
export class PandocPreviewSession {
    private readonly files: PreviewFiles;
    private readonly tempFiles = new Set<string>();
    private runId = 0;

    constructor(files: PreviewFiles) {
        this.files = files;
    }

    async beginRun(extension: string): Promise<PandocPreviewRun> {
        this.runId += 1;
        const id = this.runId;

        return { id, outputPath: await this.createTempFile(extension) };
    }

    isCurrentRun(run: PandocPreviewRun): boolean {
        return run.id === this.runId;
    }

    async removeIfStale(run: PandocPreviewRun): Promise<boolean> {
        if (this.isCurrentRun(run)) {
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
        this.runId += 1;
        const paths = Array.from(this.tempFiles);
        this.tempFiles.clear();

        await Promise.all(paths.map(path => this.files.remove(path)));
    }

    private async removeTempFile(path: string): Promise<void> {
        this.tempFiles.delete(path);
        await this.files.remove(path);
    }
}
