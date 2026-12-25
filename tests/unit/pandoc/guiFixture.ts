import { jest } from '@jest/globals';

import type { PandocRunResult } from '../../../src/pandoc/core';
import type { ObsidianPandocGuiDependencies } from '../../../src/pandoc/gui/obsidian/dependencies';

/** Dependencies of the export UI for which every call of Pandoc succeeds without an output. */
export function createDependencies(
    overrides: Partial<ObsidianPandocGuiDependencies> = {}
): ObsidianPandocGuiDependencies {
    return {
        catalogProcess: {
            run: async () => createRunResult(),
            getVersion: async () => ({
                available: true,
                version: '3.1',
                result: createRunResult()
            })
        },
        catalogShellRunner: async () => createRunResult(),
        exportSystem: createExportSystem(),
        exportUser: {
            confirmOverwrite: async path => path,
            openOutput: async () => undefined,
            revealOutput: async () => undefined
        },
        installOdtPreviewAddon: jest.fn(async () => ({
            enabled: true,
            status: 'installed' as const,
            version: 'test',
            installPath: '/addons/webodf-test'
        })),
        makePreviewTempPath: async (extension, runId) => `/tmp/preview-${runId}${extension}`,
        removeOdtPreviewAddon: jest.fn(async () => ({
            enabled: false,
            status: 'not-installed' as const
        })),
        ...overrides
    };
}

export function createExportSystem(
    overrides: Partial<ObsidianPandocGuiDependencies['exportSystem']> = {}
): ObsidianPandocGuiDependencies['exportSystem'] {
    return {
        runProcess: async () => createRunResult(),
        runShell: async () => createRunResult(),
        exists: async () => false,
        ensureDir: async () => undefined,
        readText: async () => '',
        readBinary: async () => new Uint8Array(),
        writeFile: async () => undefined,
        removeFile: async () => undefined,
        makeTempPath: async extension => `/tmp/preview${extension}`,
        platform: () => ({ os: 'linux', isDesktop: true }),
        pathDelimiter: () => ':',
        ...overrides
    };
}

export function createApp() {
    return {
        workspace: {
            getActiveFile: () => null
        },
        vault: {
            adapter: {
                getBasePath: () => '/vault',
                getFullPath: (path: string) => `/vault/${path}`
            },
            config: {},
            configDir: '.obsidian'
        },
        metadataCache: {
            getCache: () => null,
            getFirstLinkpathDest: () => null
        }
    } as never;
}

export function createRunResult(overrides: Partial<PandocRunResult> = {}): PandocRunResult {
    return {
        executable: 'pandoc',
        args: [],
        exitCode: 0,
        signal: null,
        stdout: '',
        stderr: '',
        timedOut: false,
        durationMs: 1,
        ok: true,
        ...overrides
    };
}
