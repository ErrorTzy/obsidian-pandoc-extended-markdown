import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { resolve } from 'path';

import {
    createOrReplaceFile,
    deleteFileIfExists,
    openFileInActiveLeaf
} from '../helpers/pandocSyntaxParity';
import {
    clickInExportDialog,
    getExportDialogState,
    getFileOption,
    hasExportDialog,
    runExportCommand,
    typeFileOption,
    waitForExportDialog,
    waitForExportDialogState
} from '../helpers/exportDialogUi';
import { closeOpenModals } from '../helpers/pandocPresetUi';

const outputDir = resolve('tests/e2e/.tmp/pandoc-export-modal-close');
const vaultNotePath = 'pandoc-export-modal-close.md';
const outputExtensionNotePath = 'pandoc-export-output-extension.md';
const outputDirSettingsNotePath = 'pandoc-export-output-dir-settings.md';
const profileId = 'e2e-html-fragment';

describe('Pandoc export modal', () => {
    before(async () => {
        await browser.reloadObsidian({
            vault: './tests/e2e/vaults/test-vault'
        });
    });

    after(async () => {
        await restoreElectronOpenPath();
        await deleteFileIfExists(vaultNotePath);
        await deleteFileIfExists(outputExtensionNotePath);
        await deleteFileIfExists(outputDirSettingsNotePath);
        await rm(outputDir, { recursive: true, force: true });
    });

    it('closes after successful export even when opening the exported file hangs', async function () {
        const pandocPath = getPandocPath();
        if (!pandocPath) {
            this.skip();
        }

        await rm(outputDir, { recursive: true, force: true });
        await mkdir(outputDir, { recursive: true });
        await createOrReplaceFile(vaultNotePath, '# Export\n\nText\n');
        await openFileInActiveLeaf(vaultNotePath);
        await waitForActiveFile(vaultNotePath);
        // The stub comes first, so that nothing is ever opened.
        await makeElectronOpenPathHang();
        await configurePandocExport(pandocPath, 'open');

        await runExportCommand();
        await clickInExportDialog('Export');

        await waitForExportDialog(false);
        expect(await hasExportDialog()).toBe(false);
    });

    it('updates outputExtension in the output path when the output format changes', async () => {
        await createOrReplaceFile(outputExtensionNotePath, '# Output extension\n');
        await openFileInActiveLeaf(outputExtensionNotePath);
        await waitForActiveFile(outputExtensionNotePath);
        await configurePandocExportForPreview();

        await runExportCommand();
        await typeFileOption('to', 'docx');
        await waitForExportDialogState(({ command }) => command.includes('-t docx'), 'the command to write DOCX');

        const { command, extension, name } = await getExportDialogState();
        expect(command).toContain('pandoc-export-output-extension.docx');
        expect(command).not.toContain('pandoc-export-output-extension.html');
        expect(`${name}${extension}`).toBe('pandoc-export-output-extension.docx');
        expect(await getFileOption('output')).toBe('pandoc-export-output-extension.docx');
    });

    it('updates outputDir from the configured custom output folder', async () => {
        const customFolder = resolve(outputDir, 'custom-current');
        const staleLastFolder = resolve(outputDir, 'stale-last');

        await closeOpenModals();
        await createOrReplaceFile(outputDirSettingsNotePath, '# Output dir settings\n');
        await openFileInActiveLeaf(outputDirSettingsNotePath);
        await waitForActiveFile(outputDirSettingsNotePath);
        await configurePandocExportWithCustomOutputDir(customFolder, staleLastFolder);

        await runExportCommand();
        await waitForExportDialogState(({ command }) => command.includes(customFolder), 'the custom output folder');

        const { command, folder } = await getExportDialogState();
        expect(command).not.toContain(staleLastFolder);
        expect(folder).toBe('custom-current');
    });

    it('ends Pandoc with the button of the progress bar', async () => {
        const slowPandoc = resolve(outputDir, 'slow-pandoc');
        const pidPath = resolve(outputDir, `pid-${Date.now()}`);
        await mkdir(outputDir, { recursive: true });
        await writeFile(slowPandoc, [
            '#!/bin/sh',
            'case "$*" in',
            `    *${vaultNotePath}*) echo $$ > '${pidPath}'; sleep 50 ;;`,
            '    *) echo "pandoc 3.14" ;;',
            'esac',
            ''
        ].join('\n'), { mode: 0o755 });

        await closeOpenModals();
        await createOrReplaceFile(vaultNotePath, '# Export\n');
        await openFileInActiveLeaf(vaultNotePath);
        await waitForActiveFile(vaultNotePath);
        await configurePandocExport(slowPandoc, 'message');
        await runExportCommand();
        await clickInExportDialog('Export');

        const cancelButton = browser.$('.pem-export-strip.is-running button');
        await cancelButton.waitForClickable();
        const readPid = async () => Number(await readFile(pidPath, 'utf8').catch(() => ''));
        await browser.waitUntil(async () => await readPid() > 0);
        const pid = await readPid();
        expect(isRunning(pid)).toBe(true);

        await cancelButton.click();
        await browser.waitUntil(() => !isRunning(pid), { timeout: 5000, timeoutMsg: 'Expected Pandoc to end' });
        await cancelButton.waitForExist({ reverse: true });
        expect((await getExportDialogState()).strip).toMatch(/cancelled/i);
        await closeOpenModals();
    });
});

function isRunning(pid: number): boolean {
    try {
        return process.kill(pid, 0);
    } catch {
        return false;
    }
}

function getPandocPath(): string | undefined {
    try {
        const pandocPath = execFileSync('which', ['pandoc'], { encoding: 'utf8' }).trim();
        execFileSync(pandocPath, ['--version'], { stdio: 'ignore' });
        return pandocPath;
    } catch {
        return undefined;
    }
}

async function configurePandocExport(pandocPath: string, afterExport: 'message' | 'open'): Promise<void> {
    await browser.execute(async (
        executable: string,
        folder: string,
        profile: string,
        after: string
    ) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        if (!plugin?.settings) {
            throw new Error('Pandoc Extended Markdown plugin did not load.');
        }

        plugin.settings.pandocExport = {
            ...(plugin.settings.pandocExport ?? {}),
            enabled: true,
            pandocPath: executable,
            defaultOutputFolderMode: 'custom',
            customOutputFolder: folder,
            lastOutputFolder: folder,
            lastExportProfileId: profile,
            showOverwriteConfirmation: false,
            afterExport: after,
            profiles: [{
                id: profile,
                name: 'E2E HTML fragment',
                type: 'pandoc',
                from: [
                    'markdown',
                    '+fancy_lists',
                    '+definition_lists',
                    '+fenced_divs',
                    '+superscript',
                    '+subscript',
                    '+wikilinks_title_after_pipe'
                ].join(''),
                to: 'html',
                extension: '.html',
                standalone: false,
                luaFilters: [
                    '${luaFilterDir}/FencedDivExtendedSyntax.lua',
                    '${luaFilterDir}/CustomLabelList.lua'
                ],
                resourcePaths: ['${currentDir}', '${vaultDir}']
            }]
        };

        await plugin.saveSettings();
    }, pandocPath, outputDir, profileId, afterExport);
}

async function configurePandocExportForPreview(): Promise<void> {
    await browser.execute(async (folder: string, profile: string) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        if (!plugin?.settings) {
            throw new Error('Pandoc Extended Markdown plugin did not load.');
        }

        plugin.settings.pandocExport = {
            ...(plugin.settings.pandocExport ?? {}),
            enabled: true,
            pandocPath: '',
            defaultOutputFolderMode: 'custom',
            customOutputFolder: folder,
            lastOutputFolder: folder,
            lastExportProfileId: profile,
            showOverwriteConfirmation: false,
            afterExport: 'message',
            profiles: [{
                id: profile,
                name: 'E2E output extension',
                type: 'pandoc',
                from: 'markdown',
                to: 'html',
                extension: '.html',
                outputPath: '${outputDir}/${currentFileName}${outputExtension}',
                standalone: false
            }]
        };

        await plugin.saveSettings();
    }, outputDir, profileId);
}

async function configurePandocExportWithCustomOutputDir(
    customFolder: string,
    staleLastFolder: string
): Promise<void> {
    await browser.execute(async (
        nextCustomFolder: string,
        nextLastFolder: string,
        profile: string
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
            defaultOutputFolderMode: 'custom',
            customOutputFolder: nextCustomFolder,
            lastOutputFolder: nextLastFolder,
            lastExportProfileId: profile,
            showOverwriteConfirmation: false,
            afterExport: 'message',
            profiles: [{
                id: profile,
                name: 'E2E output dir settings',
                type: 'pandoc',
                from: 'markdown',
                to: 'html',
                extension: '.html',
                outputPath: '${outputDir}/${currentFileName}${outputExtension}',
                standalone: false
            }]
        };

        await plugin.saveSettings();
    }, customFolder, staleLastFolder, profileId);
}

async function makeElectronOpenPathHang(): Promise<void> {
    await browser.execute(() => {
        const host = window as typeof window & {
            require?: (name: string) => {
                remote?: {
                    shell?: {
                        openPath?: (path: string) => Promise<string>;
                    };
                };
            };
            __pemRestoreOpenPath?: () => void;
        };
        const electron = host.require?.('electron');
        const shell = electron?.remote?.shell;
        const originalOpenPath = shell?.openPath;
        if (!shell || !originalOpenPath) {
            throw new Error('Electron shell.openPath is unavailable.');
        }

        host.__pemRestoreOpenPath = () => {
            shell.openPath = originalOpenPath;
        };
        shell.openPath = () => {
            return new Promise(() => undefined);
        };
    });
}

async function restoreElectronOpenPath(): Promise<void> {
    await browser.execute(() => {
        const host = window as typeof window & {
            __pemRestoreOpenPath?: () => void;
        };
        host.__pemRestoreOpenPath?.();
        delete host.__pemRestoreOpenPath;
    });
}

async function waitForActiveFile(path: string): Promise<void> {
    await browser.waitUntil(async () => {
        return browser.execute((filePath: string) => {
            // @ts-ignore
            return app.workspace.getActiveFile()?.path === filePath;
        }, path);
    }, {
        timeout: 5000,
        timeoutMsg: `Expected active file ${path}`
    });
}
