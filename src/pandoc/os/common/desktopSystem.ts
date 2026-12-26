import { dirname, joinPath } from '../../core';
import { getPlatformInfo, getProcessEnv } from './environment';
import { importDesktopModule } from './nodeModule';
import { runProcess, runShellCommand } from './processes';
import { findProgramFile } from './programs';
import type {
    PandocPlatformInfo,
    PandocRunRequest,
    PandocRunResult,
    PandocShellRequest,
    PandocSystemPort
} from '../../core';

type CryptoModule = typeof import('crypto');
type FsModule = typeof import('fs');
type OsModule = typeof import('os');

export class DesktopPandocSystem implements PandocSystemPort {
    private tempFileCount = 0;

    runProcess(request: PandocRunRequest): Promise<PandocRunResult> {
        return runProcess(request);
    }

    runShell(request: PandocShellRequest): Promise<PandocRunResult> {
        return runShellCommand(request);
    }

    async exists(path: string): Promise<boolean> {
        const fs = await importFs();
        return fs.existsSync(path);
    }

    async isSameFile(a: string, b: string): Promise<boolean> {
        const fs = await importFs();
        const [first, second] = [a, b].map(path => fs.statSync(path, { bigint: true, throwIfNoEntry: false }));
        // Some network drives have no numbers for files.
        return Boolean(first?.ino && first.ino === second?.ino && first.dev === second.dev);
    }

    async findProgram(name: string, searchPath?: string): Promise<string | undefined> {
        const fs = await importFs();
        return findProgramFile(name, searchPath, {
            os: this.platform().os,
            env: getProcessEnv(),
            isProgram: path => isProgram(fs, path),
            listFolders: path => listFolders(fs, path)
        });
    }

    async ensureParentDir(path: string): Promise<void> {
        const fs = await importFs();
        const dir = dirname(path);
        if (dir) fs.mkdirSync(dir, { recursive: true });
    }

    async readText(path: string): Promise<string> {
        const fs = await importFs();
        return fs.readFileSync(path, 'utf8');
    }

    async readBinary(path: string): Promise<Uint8Array> {
        const fs = await importFs();
        return new Uint8Array(fs.readFileSync(path));
    }

    async writeFile(path: string, data: Uint8Array | string): Promise<void> {
        const fs = await importFs();
        await this.ensureParentDir(path);
        fs.writeFileSync(path, data);
    }

    async remove(path: string): Promise<void> {
        const fs = await importFs();
        fs.rmSync(path, { recursive: true, force: true });
    }

    async makeTempPath(extension: string): Promise<string> {
        const os = await importDesktopModule<OsModule>('os');
        this.tempFileCount += 1;

        return joinPath(
            os.tmpdir(),
            'obsidian-pandoc-extended-markdown',
            `pandoc-preview-${Date.now()}-${this.tempFileCount}${extension}`
        );
    }

    async sha256(data: Uint8Array): Promise<string> {
        const crypto = await importDesktopModule<CryptoModule>('crypto');
        return crypto.createHash('sha256').update(data).digest('hex');
    }

    platform(): PandocPlatformInfo {
        return getPlatformInfo();
    }

    pathDelimiter(): string {
        return this.platform().os === 'windows' ? ';' : ':';
    }
}

function isProgram(fs: FsModule, path: string): boolean {
    try {
        fs.accessSync(path, fs.constants.X_OK);
        return fs.statSync(path).isFile();
    } catch {
        return false;
    }
}

function listFolders(fs: FsModule, path: string): string[] {
    try {
        return fs.readdirSync(path);
    } catch {
        return [];
    }
}

function importFs(): Promise<FsModule> {
    return importDesktopModule<FsModule>('fs');
}
