import { jest } from '@jest/globals';
import { App, Modal } from 'obsidian';

import type { PandocRunRequest, PandocRunResult } from '../../../src/pandoc/core/export/types';
import type { PandocDesktopPort, PandocSystemPort } from '../../../src/pandoc/core/ports';
import type { ObsidianPandocGuiDependencies } from '../../../src/pandoc/gui/obsidian/dependencies';
import type { PreviewArea } from '../../../src/pandoc/gui/obsidian/renderers/types';

/** Dependencies of the export UI for which every call of Pandoc succeeds without an output. */
export function createDependencies(
    overrides: Partial<ObsidianPandocGuiDependencies> = {}
): ObsidianPandocGuiDependencies {
    return {
        system: createSystem(),
        desktop: createDesktop(),
        platformEnvDefaults: {},
        runtimeEnv: {},
        installOdtPreviewAddon: jest.fn(async () => ({
            enabled: true,
            status: 'installed' as const,
            version: 'test',
            installPath: '/addons/webodf-test'
        })),
        removeOdtPreviewAddon: jest.fn(async () => ({
            enabled: false,
            status: 'not-installed' as const
        })),
        ...overrides
    };
}

export function createSystem(overrides: Partial<PandocSystemPort> = {}): PandocSystemPort {
    return {
        runProcess: async () => createRunResult(),
        runShell: async () => createRunResult(),
        exists: async () => false,
        ensureParentDir: async () => undefined,
        readText: async () => '',
        readBinary: async () => new Uint8Array(),
        remove: async () => undefined,
        makeTempPath: async extension => `/tmp/preview${extension}`,
        platform: () => ({ os: 'linux' }),
        pathDelimiter: () => ':',
        ...overrides
    };
}

export function createDesktop(overrides: Partial<PandocDesktopPort> = {}): PandocDesktopPort {
    return {
        chooseFile: async () => undefined,
        chooseFolder: async () => undefined,
        confirmOverwrite: async path => path,
        openOutput: async () => undefined,
        revealOutput: async () => undefined,
        ...overrides
    };
}

/** A `runProcess` which succeeds, and the requests which it got. */
export function recordRuns() {
    const requests: PandocRunRequest[] = [];
    const runProcess = async (request: PandocRunRequest) => {
        requests.push(request);
        return createRunResult();
    };

    return { requests, runProcess };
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

/** An element with the methods which Obsidian adds to all elements. */
export function createContainer(): HTMLElement {
    return new Modal(new App()).contentEl;
}

const resizeCallbacks: Array<() => void> = [];

/** jsdom has no ResizeObserver, because it has no layout. */
window.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(() => callback([], this));
    }

    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
};

/** Tells all observers that sizes have changed. */
export function notifyResize(): void {
    resizeCallbacks.forEach(callback => callback());
}

export function createPreviewArea(): PreviewArea {
    return { container: createContainer(), toolbar: { left: createContainer(), center: createContainer() } };
}

export function createRunResult(overrides: Partial<PandocRunResult> = {}): PandocRunResult {
    return { ok: true, stdout: '', stderr: '', ...overrides };
}
