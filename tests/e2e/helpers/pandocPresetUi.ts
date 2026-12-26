import { browser } from '@wdio/globals';

import { deleteFileIfExists } from './pandocSyntaxParity';

export interface E2ePandocProfile {
    id: string;
    name: string;
    type: 'pandoc' | 'custom';
    extension: string;
    inputPath?: string;
    from?: string;
    to?: string;
    outputPath?: string;
    standalone?: boolean;
    resourcePaths?: string[];
    luaFilters?: string[];
    metadata?: Record<string, string>;
    extraArgs?: string[];
    commandTemplate?: string;
    shell?: boolean;
}

export const BUNDLED_FILTERS = [
    '${luaFilterDir}/FencedDivExtendedSyntax.lua',
    '${luaFilterDir}/CustomLabelList.lua'
];

export const COMMON_RESOURCE_PATHS = [
    '${currentDir}',
    '${attachmentFolderPath}',
    '${vaultDir}',
    '${embedDirs}'
];

export function defaultHtmlProfile(): E2ePandocProfile {
    return {
        id: 'html',
        name: 'HTML',
        type: 'pandoc',
        to: 'html',
        extension: '.html',
        standalone: true,
        resourcePaths: [...COMMON_RESOURCE_PATHS],
        luaFilters: [...BUNDLED_FILTERS],
        extraArgs: [
            '--embed-resources',
            '--metadata',
            'title=${currentFileName}',
        ]
    };
}

export function modifiedHtmlProfile(): E2ePandocProfile {
    return {
        ...defaultHtmlProfile(),
        resourcePaths: ['/modified/html/assets', ...COMMON_RESOURCE_PATHS],
        extraArgs: [
            '--toc',
            ...(defaultHtmlProfile().extraArgs ?? [])
        ]
    };
}

export function defaultDocxProfile(): E2ePandocProfile {
    return {
        id: 'docx',
        name: 'DOCX',
        type: 'pandoc',
        to: 'docx',
        extension: '.docx',
        standalone: false,
        resourcePaths: [...COMMON_RESOURCE_PATHS],
        luaFilters: [...BUNDLED_FILTERS]
    };
}

export function researchHtmlProfile(): E2ePandocProfile {
    return {
        id: 'research-html',
        name: 'Research HTML',
        type: 'pandoc',
        inputPath: '${currentPath}',
        from: 'markdown',
        to: 'html',
        extension: '.html',
        outputPath: '${outputDir}/${currentFileName}-research${outputExtension}',
        standalone: false,
        resourcePaths: ['/research/assets'],
        luaFilters: [...BUNDLED_FILTERS],
        extraArgs: ['--toc']
    };
}

export function seedProfiles(): E2ePandocProfile[] {
    return [
        modifiedHtmlProfile(),
        defaultDocxProfile(),
        researchHtmlProfile()
    ];
}

export async function seedPandocExportSettings(
    profiles: E2ePandocProfile[],
    lastExportProfileId = profiles[0]?.id
): Promise<void> {
    await browser.execute(async (
        nextProfiles: E2ePandocProfile[],
        selectedProfileId: string | undefined
    ) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        if (!plugin?.settings) {
            throw new Error('Pandoc Extended Markdown plugin did not load.');
        }

        plugin.settings.pandocExport = {
            ...(plugin.settings.pandocExport ?? {}),
            enabled: true,
            pandocPath: '',
            defaultOutputFolderMode: 'current',
            customOutputFolder: '',
            lastOutputFolder: '',
            lastExportProfileId: selectedProfileId,
            showOverwriteConfirmation: false,
            afterExport: 'message',
            lastProfileIds: {},
            suggestRuntimeEnvVariables: false,
            profiles: JSON.parse(JSON.stringify(nextProfiles))
        };

        await plugin.saveSettings();
    }, profiles, lastExportProfileId);
}

export async function getNoticeTexts(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll('.notice'))
            .map(notice => notice.textContent ?? '')
            .filter(Boolean)
    );
}

export async function waitForNoticeContaining(text: string): Promise<void> {
    await browser.waitUntil(async () =>
        (await getNoticeTexts()).some(notice => notice.includes(text)), {
        timeout: 5000,
        timeoutMsg: `Expected notice containing ${text}`
    });
}

/** Mark the notices which are shown now, as they can disappear before new ones are shown. */
export async function markNoticesAsOld(): Promise<void> {
    await browser.execute(() => document.querySelectorAll<HTMLElement>('.notice')
        .forEach(notice => { notice.dataset.isOld = 'true'; }));
}

export async function waitForNewNoticeContaining(text: string): Promise<void> {
    await browser.waitUntil(async () => browser.execute((expected: string) =>
        Array.from(document.querySelectorAll('.notice:not([data-is-old])'))
            .some(notice => notice.textContent?.includes(expected)), text), {
        timeout: 5000,
        timeoutMsg: `Expected new notice containing ${text}`
    });
}

export async function getPersistedProfiles(): Promise<E2ePandocProfile[]> {
    return browser.execute(() => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        return JSON.parse(JSON.stringify(plugin.settings.pandocExport?.profiles ?? []));
    });
}

export async function getSavedDataProfiles(): Promise<E2ePandocProfile[]> {
    return browser.execute(async () => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        const savedData = await plugin.loadData();
        return JSON.parse(JSON.stringify(savedData?.pandocExport?.profiles ?? []));
    });
}

/** Closes all dialogs, and discards their unsaved changes. */
export async function closeOpenModals(): Promise<void> {
    await browser.execute(async () => {
        const discardChanges = async () => {
            Array.from(document.querySelectorAll<HTMLButtonElement>('.pem-pandoc-question-modal button'))
                .find(button => button.textContent === 'Discard')?.click();
            await new Promise(resolve => window.setTimeout(resolve, 0));
        };
        await discardChanges();
        for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('.modal-close-button'))) {
            button.click();
            await discardChanges();
        }
    });
}

export async function getQuestionText(): Promise<string | undefined> {
    return browser.execute(() =>
        document.querySelector('.pem-pandoc-question-modal .modal-content')?.textContent ?? undefined);
}

export async function answerQuestion(answer: string): Promise<void> {
    await browser.$('.pem-pandoc-question-modal').$(`button=${answer}`).click();
    await browser.pause(50);
}

export async function deleteVaultFileIfExists(path: string): Promise<void> {
    await deleteFileIfExists(path);
}

export async function installSettingsSaveHarness(): Promise<void> {
    await browser.execute(() => {
        type SaveCall = {
            resolved: boolean;
            resolve: () => void;
            snapshot: Record<string, unknown>;
        };
        type HarnessWindow = Window & {
            __pemPersistedSettings?: Record<string, unknown>;
            __pemRestoreSettingsSave?: () => void;
            __pemSettingsSaveCalls?: SaveCall[];
        };
        const host = window as HarnessWindow;
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        if (!plugin?.settings) {
            throw new Error('Pandoc Extended Markdown plugin did not load.');
        }

        host.__pemRestoreSettingsSave?.();
        const originalSaveData = plugin.saveData.bind(plugin);
        const calls: SaveCall[] = [];
        host.__pemSettingsSaveCalls = calls;
        host.__pemPersistedSettings = undefined;
        host.__pemRestoreSettingsSave = () => {
            plugin.saveData = originalSaveData;
            delete host.__pemRestoreSettingsSave;
            delete host.__pemSettingsSaveCalls;
            delete host.__pemPersistedSettings;
        };

        plugin.saveData = (data: Record<string, unknown>) => {
            const snapshot = JSON.parse(JSON.stringify(data));
            return new Promise<void>(resolve => {
                calls.push({
                    resolved: false,
                    snapshot,
                    resolve: () => {
                        host.__pemPersistedSettings = snapshot;
                        resolve();
                    }
                });
            });
        };
    });
}

export async function restoreSettingsSaveHarness(): Promise<void> {
    await browser.execute(() => {
        type HarnessWindow = Window & {
            __pemRestoreSettingsSave?: () => void;
        };
        (window as HarnessWindow).__pemRestoreSettingsSave?.();
    });
}

export async function resolveSettingsSavesInOrder(): Promise<void> {
    await browser.execute(async () => {
        type SaveCall = {
            resolved: boolean;
            resolve: () => void;
        };
        type HarnessWindow = Window & {
            __pemSettingsSaveCalls?: SaveCall[];
        };
        const delay = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));
        const calls = (window as HarnessWindow).__pemSettingsSaveCalls;
        if (!calls) throw new Error('Settings save harness is not installed.');

        let idleRounds = 0;
        for (let safety = 0; safety < 30 && idleRounds < 2; safety += 1) {
            const pendingIndex = calls.findIndex(call => !call.resolved);
            if (pendingIndex === -1) {
                idleRounds += 1;
                await delay(25);
                continue;
            }

            idleRounds = 0;
            calls[pendingIndex].resolved = true;
            calls[pendingIndex].resolve();
            await delay(25);
        }
    });
}

export async function getHarnessPersistedProfiles(): Promise<E2ePandocProfile[]> {
    return browser.execute(() => {
        type HarnessWindow = Window & {
            __pemPersistedSettings?: {
                pandocExport?: {
                    profiles?: E2ePandocProfile[];
                };
            };
        };
        return (window as HarnessWindow).__pemPersistedSettings
            ?.pandocExport
            ?.profiles ?? [];
    });
}
