import { jest } from '@jest/globals';
import * as obsidian from 'obsidian';
import { load } from 'js-yaml';
import { App, Keymap, Modal } from 'obsidian';

import { CitationLibrary } from '../../../src/pandoc/core/citations/citationLibrary';
import { PdfFontLibrary } from '../../../src/pandoc/core/pdf/fontLibrary';
import type { PandocRunRequest, PandocRunResult } from '../../../src/pandoc/core/export/types';
import type { PandocDesktopPort, PandocSystemPort } from '../../../src/pandoc/core/ports';
import type { ObsidianPandocGuiDependencies } from '../../../src/pandoc/gui/obsidian/dependencies';
import type { PreviewArea } from '../../../src/pandoc/gui/obsidian/renderers/types';

/** Dependencies of the export UI for which every call of Pandoc succeeds without an output. */
export function createDependencies(
    overrides: Partial<ObsidianPandocGuiDependencies> = {}
): ObsidianPandocGuiDependencies {
    const system = overrides.system ?? createSystem();
    return {
        system,
        desktop: createDesktop(),
        fontLibrary: new PdfFontLibrary(system, { listFonts: async () => [] }),
        citationLibrary: new CitationLibrary(system, load),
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
        isSameFile: async () => false,
        // All programs are installed.
        findProgram: async name => name,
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
        keymap: new Keymap() as unknown,
        workspace: {
            getActiveFile: () => null
        },
        vault: {
            adapter: {
                getBasePath: () => '/vault',
                getFullPath: (path: string) => `/vault/${path}`
            },
            config: {},
            configDir: '.obsidian',
            getFiles: () => []
        },
        metadataCache: {
            getCache: () => null,
            getFirstLinkpathDest: () => null
        }
    } as never;
}

/** The question which is shown on top of a dialog, if there is one. */
export function recordQuestions() {
    const questions: Modal[] = [];
    const open = Modal.prototype.open;
    jest.spyOn(Modal.prototype, 'open').mockImplementation(function (this: Modal) {
        open.call(this);
        if (this.modalEl.classList.contains('pem-pandoc-question-modal')) questions.push(this);
    });

    return {
        questions,
        answer: async (text: string) => {
            clickButton(questions[questions.length - 1].contentEl, text);
            await Promise.resolve();
        }
    };
}

export function clickButton(container: ParentNode, text: string): void {
    Array.from(container.querySelectorAll('button')).find(({ textContent }) => textContent === text)!.click();
}

/** The content of all notices from now on. */
export function recordNotices(): Array<string | DocumentFragment> {
    const notices: Array<string | DocumentFragment> = [];
    jest.spyOn(obsidian, 'Notice').mockImplementation(((content: string | DocumentFragment) => {
        notices.push(content);
        return { hide: () => undefined };
    }) as never);

    return notices;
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
