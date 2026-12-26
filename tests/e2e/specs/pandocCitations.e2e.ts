import { browser, expect } from '@wdio/globals';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';

import { closeOpenModals } from '../helpers/pandocPresetUi';
import { createOrReplaceFile, deleteFileIfExists, openFileInActiveLeaf } from '../helpers/pandocSyntaxParity';

const outputDir = resolve('tests/e2e/.tmp/pandoc-citations');
const outputPath = resolve(outputDir, 'pandoc-citations.html');
const ownStylePath = resolve(outputDir, 'institute.csl');
const notePath = 'pandoc-citations.md';
const sourcePath = 'pandoc-citations.bib';
const longTimeout = 60_000;

const NOTE = '::: Theorem & #thm\nA bound exists.\n:::\n\nBy @thm, the proof is standard [@rudin, p. 89].\n';
const SOURCES = '@book{rudin, author={Rudin, Walter}, title={Principles of Mathematical Analysis}, year={1976}}\n';

describe('Citations in Pandoc exports', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
        rmSync(outputDir, { recursive: true, force: true });
        mkdirSync(outputDir, { recursive: true });
        writeFileSync(ownStylePath, readFileSync('csl/ieee.csl', 'utf8').replace(/<title>[^<]*/, '<title>Our Institute'));
        await createOrReplaceFile(notePath, NOTE);
        await createOrReplaceFile(sourcePath, SOURCES);
        await openFileInActiveLeaf(notePath);
        await seedSettings();
    });

    after(async () => {
        await closeOpenModals();
        await deleteFileIfExists(notePath);
        await deleteFileIfExists(sourcePath);
        rmSync(outputDir, { recursive: true, force: true });
    });

    it('take the sources from the vault, and the style from a list with samples', async () => {
        await runCommand('pandoc-export');
        await waitForText('.pem-pandoc-citations', 'it does not say where they are listed');
        await clickButton('.pem-pandoc-citations', 'Use “pandoc-citations.bib”');
        await waitForText('.pem-pandoc-citations', 'This note cites 1 source.');
        await waitForPreview('Rudin 1976, 89');

        await browser.$('.pem-pandoc-style-picker-button').click();
        // Pandoc makes the sample of a file of the user.
        await waitForText('.pem-pandoc-style-own', '[1, p. 89]');
        await browser.keys('vancouver');
        await browser.waitUntil(async () => (await textOf('.pem-pandoc-style-row')).startsWith('Vancouver'));
        await browser.keys('Enter');
        await waitForText('.pem-pandoc-command-preview', 'csl/nlm-citation-sequence.csl');
        await waitForPreview('standard (1)');
        expect(await browser.execute(() => document.activeElement?.className)).toContain('style-picker-button');

        await clickButton('.pem-export-footer', 'Export');
        await waitForText('body', `Exported ${outputPath}`);
        const html = readFileSync(outputPath, 'utf8').replace(/<[^>]*>/g, '');
        expect(html).toMatch(/By Theorem\s1, the proof is standard \(1\)\./);
        expect(html).toContain('Rudin W. Principles of mathematical analysis');
        await closeOpenModals();
    });

    it('stop an export without the dialog if the style is gone, and ask', async () => {
        rmSync(outputPath, { force: true });
        rmSync(ownStylePath);
        await browser.execute(async (style: string) => {
            // @ts-ignore
            const plugin = app.plugins.plugins['pandoc-extended-markdown'];
            plugin.settings.pandocExport.citations.style = style;
            await plugin.saveSettings();
        }, ownStylePath);
        await runCommand('pandoc-export-previous');
        await waitForText('.notice', 'The file “institute.csl” is gone.');
        expect(existsSync(outputPath)).toBe(false);

        await clickButton('.notice', 'Choose another style');
        await browser.$('.pem-pandoc-style-row').waitForExist();
        await browser.keys('ieee');
        await browser.waitUntil(async () => (await textOf('.pem-pandoc-style-row')).startsWith('IEEE'));
        await browser.keys('Enter');
        await waitForText('body', `Exported ${outputPath}`);
        expect(readFileSync(outputPath, 'utf8')).toContain('[1, p. 89]');
    });
});

function runCommand(name: string): Promise<void> {
    return browser.execute((id: string) => {
        // @ts-ignore
        app.commands.executeCommandById(`pandoc-extended-markdown:${id}`);
    }, name);
}

function seedSettings(): Promise<void> {
    return browser.execute(async (folder: string, style: string) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        plugin.settings.pandocExport = {
            ...plugin.settings.pandocExport,
            enabled: true,
            pandocPath: '',
            citations: { bibliography: '', style: '', styleFiles: [style] },
            defaultOutputFolderMode: 'custom',
            customOutputFolder: folder,
            lastExportProfileId: 'html',
            afterExport: 'message',
            showOverwriteConfirmation: false
        };
        await plugin.saveSettings();
    }, outputDir, ownStylePath);
}

function waitForPreview(text: string) {
    return browser.waitUntil(() => browser.execute((expected: string) => {
        const frame = document.querySelector<HTMLIFrameElement>('.pem-pandoc-preview-body iframe');
        const body = document.querySelector('.pem-pandoc-preview-body');
        return `${frame?.contentDocument?.body?.textContent ?? ''}${frame?.srcdoc ?? ''}${body?.textContent ?? ''}`
            .replace(/<[^>]*>/g, '').includes(expected);
    }, text), { timeout: longTimeout, timeoutMsg: `Expected ${text} in the preview` });
}

function waitForText(selector: string, text: string) {
    return browser.waitUntil(async () => (await textOf(selector)).includes(text), {
        timeout: longTimeout, timeoutMsg: `Expected ${text} in ${selector}`
    });
}

function textOf(selector: string): Promise<string> {
    return browser.execute((query: string) => document.querySelector(query)?.textContent ?? '', selector);
}

async function clickButton(selector: string, text: string): Promise<void> {
    await browser.execute((query: string, label: string) => {
        const button = (Array.from(document.querySelectorAll(`${query} button`)) as HTMLButtonElement[])
            .find(item => item.textContent === label);
        if (!button) throw new Error(`Button not found: ${label}`);
        button.click();
    }, selector, text);
}
