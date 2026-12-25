import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { resolve } from 'path';

import {
    createOrReplaceFile,
    deleteFileIfExists,
    openFileInActiveLeaf
} from '../helpers/pandocSyntaxParity';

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
        await configurePandocExport(pandocPath);
        await makeElectronOpenPathHang();

        await executeCommandBySuffix('pandoc-export');
        await waitForExportModal(true);
        await clickExportButton();

        await browser.waitUntil(async () => !await hasExportModal(), {
            timeout: 10000,
            timeoutMsg: 'Expected Pandoc export modal to close after successful export'
        });
        expect(await hasExportModal()).toBe(false);
    });

    it('updates outputExtension in the output path when the output format changes', async () => {
        await createOrReplaceFile(outputExtensionNotePath, '# Output extension\n');
        await openFileInActiveLeaf(outputExtensionNotePath);
        await waitForActiveFile(outputExtensionNotePath);
        await configurePandocExportForPreview();

        await executeCommandBySuffix('pandoc-export');
        await waitForExportModal(true);

        await setExportModalToFormat('docx');
        await browser.waitUntil(async () =>
            (await getExportModalCommandPreview()).includes('-t docx'), {
            timeout: 5000,
            timeoutMsg: 'Expected command preview to use docx output format'
        });

        const preview = await getExportModalCommandPreview();
        expect(preview).toContain('pandoc-export-output-extension.docx');
        expect(preview).not.toContain('pandoc-export-output-extension.html');
        expect(await getExportModalOutputFileName()).toBe('pandoc-export-output-extension.docx');
    });

    it('updates outputDir from the configured custom output folder', async () => {
        const customFolder = resolve(outputDir, 'custom-current');
        const staleLastFolder = resolve(outputDir, 'stale-last');

        await closeOpenModals();
        await createOrReplaceFile(outputDirSettingsNotePath, '# Output dir settings\n');
        await openFileInActiveLeaf(outputDirSettingsNotePath);
        await waitForActiveFile(outputDirSettingsNotePath);
        await configurePandocExportWithCustomOutputDir(customFolder, staleLastFolder);

        await executeCommandBySuffix('pandoc-export');
        await waitForExportModal(true);

        await browser.waitUntil(async () =>
            (await getExportModalCommandPreview()).includes(customFolder), {
            timeout: 5000,
            timeoutMsg: 'Expected command preview to use custom output folder'
        });

        const preview = await getExportModalCommandPreview();
        expect(preview).toContain(customFolder);
        expect(preview).not.toContain(staleLastFolder);
    });

    it('ends Pandoc with the button of the progress message', async () => {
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
        await configurePandocExport(slowPandoc);
        await executeCommandBySuffix('pandoc-export');
        await waitForExportModal(true);
        await clickExportButton();

        const cancelButton = browser.$('.notice button');
        await cancelButton.waitForClickable();
        const readPid = async () => Number(await readFile(pidPath, 'utf8').catch(() => ''));
        await browser.waitUntil(async () => await readPid() > 0);
        const pid = await readPid();
        expect(isRunning(pid)).toBe(true);

        await cancelButton.click();
        await browser.waitUntil(() => !isRunning(pid), { timeout: 5000, timeoutMsg: 'Expected Pandoc to end' });
        await cancelButton.waitForExist({ reverse: true });
        const notices = await browser.execute(() =>
            Array.from(document.querySelectorAll('.notice'), notice => notice.textContent));
        expect(notices.join('\n')).toMatch(/cancelled/i);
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

async function configurePandocExport(pandocPath: string): Promise<void> {
    await browser.execute(async (
        executable: string,
        folder: string,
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
            pandocPath: executable,
            defaultOutputFolderMode: 'custom',
            customOutputFolder: folder,
            lastOutputFolder: folder,
            lastExportProfileId: profile,
            showOverwriteConfirmation: false,
            openOutputFile: true,
            revealOutputFile: false,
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
    }, pandocPath, outputDir, profileId);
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

async function executeCommandBySuffix(suffix: string): Promise<void> {
    await browser.execute(async (commandSuffix: string) => {
        // @ts-ignore
        const commands = app.commands.commands ?? {};
        const commandId = Object.keys(commands).find(id =>
            id === commandSuffix || id.endsWith(`:${commandSuffix}`)
        );
        if (!commandId) {
            throw new Error(`Command not registered: ${commandSuffix}`);
        }

        const command = commands[commandId];
        if (typeof command.callback === 'function') {
            await command.callback();
            return;
        }

        // @ts-ignore
        await app.commands.executeCommandById(commandId);
    }, suffix);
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

async function waitForExportModal(expected: boolean): Promise<void> {
    await browser.waitUntil(async () => expected ? await hasExportModalReady() : !await hasExportModal(), {
        timeout: 5000,
        timeoutMsg: expected ? 'Expected Pandoc export modal to open' : 'Expected Pandoc export modal to close'
    });
}

async function closeOpenModals(): Promise<void> {
    await browser.execute(() => {
        for (const button of Array.from(document.querySelectorAll('.modal-close-button'))) {
            (button as HTMLButtonElement).click();
        }
    });
}

async function hasExportModal(): Promise<boolean> {
    return browser.execute(() => {
        return Array.from(document.querySelectorAll('.modal-title'))
            .some(title => title.textContent === 'Export with pandoc');
    });
}

async function hasExportModalReady(): Promise<boolean> {
    return browser.execute(() => {
        const modals = Array.from(document.querySelectorAll('.modal')) as HTMLElement[];
        const modal = modals.find(item =>
            item.querySelector('.modal-title')?.textContent === 'Export with pandoc');
        if (!modal) return false;

        const hasRows = modal.querySelectorAll('.pem-pandoc-builder-row').length > 0;
        const hasExportButton = Array.from(modal.querySelectorAll('button'))
            .some(button => button.textContent === 'Export');
        return hasRows && hasExportButton;
    });
}

async function setExportModalToFormat(format: string): Promise<void> {
    await browser.execute((nextFormat: string) => {
        const modals = Array.from(document.querySelectorAll('.modal')) as HTMLElement[];
        const modal = modals.find(item =>
            item.querySelector('.modal-title')?.textContent === 'Export with pandoc');
        if (!modal) {
            throw new Error('Export modal not found.');
        }
        const rows = Array.from(modal.querySelectorAll('.pem-pandoc-builder-row')) as HTMLElement[];
        const row = rows.find(item =>
            item.querySelector('.pem-pandoc-key-label')?.textContent === 'to format');
        if (!row) {
            throw new Error('To format row not found.');
        }
        const input = row.querySelector('.pem-pandoc-value-cell input') as HTMLInputElement | null;
        if (!input) {
            throw new Error('To format input not found.');
        }
        input.focus();
        input.dispatchEvent(new FocusEvent('focus'));
        input.value = nextFormat;
        input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }, format);
}

async function getExportModalCommandPreview(): Promise<string> {
    return browser.execute(() => {
        const modals = Array.from(document.querySelectorAll('.modal')) as HTMLElement[];
        const modal = modals.find(item =>
            item.querySelector('.modal-title')?.textContent === 'Export with pandoc');
        if (!modal) {
            throw new Error('Export modal not found.');
        }
        const preview = modal.querySelector('.pem-pandoc-command-preview');
        return preview?.textContent ?? '';
    });
}

async function getExportModalOutputFileName(): Promise<string> {
    return browser.execute(() => {
        const modals = Array.from(document.querySelectorAll('.modal')) as HTMLElement[];
        const modal = modals.find(item =>
            item.querySelector('.modal-title')?.textContent === 'Export with pandoc');
        if (!modal) {
            throw new Error('Export modal not found.');
        }
        const rows = Array.from(modal.querySelectorAll('.pem-pandoc-builder-row')) as HTMLElement[];
        const row = rows.find(item =>
            item.querySelector('.pem-pandoc-key-label')?.textContent === 'output file');
        const input = row?.querySelector('.pem-pandoc-output-file-name-part input') as HTMLInputElement | null;
        if (!input) {
            throw new Error('Output file name input not found.');
        }
        return input.value;
    });
}

async function clickExportButton(): Promise<void> {
    await browser.execute(() => {
        const buttons = Array.from(document.querySelectorAll('.modal button'));
        const exportButton = buttons.find(button => button.textContent === 'Export') as HTMLButtonElement | undefined;
        if (!exportButton) {
            throw new Error('Export button not found.');
        }
        exportButton.click();
    });
}
