import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';
import { mkdirSync, rmSync, symlinkSync } from 'fs';
import { resolve } from 'path';

import { closeOpenModals } from '../helpers/pandocPresetUi';
import { createOrReplaceFile, deleteFileIfExists, openFileInActiveLeaf } from '../helpers/pandocSyntaxParity';

const outputDir = resolve('tests/e2e/.tmp/pandoc-pdf-guidance');
const binDir = resolve(outputDir, 'bin');
const pdfPath = resolve(outputDir, 'pandoc-pdf-guidance.pdf');
const notePath = 'pandoc-pdf-guidance.md';
const chineseNote = '---\ntitle: 中文标题\n---\n\n# 第一章\n\n这是**重点**，还有 `代码` 和公式 $x^2$。\n';
// Less than the timeout of a test, so that its message is shown.
const longTimeout = 50_000;
const warningArea = '.pem-export-warnings';

describe('Pandoc export for newcomers', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
        rmSync(outputDir, { recursive: true, force: true });
        mkdirSync(binDir, { recursive: true });
    });

    beforeEach(async () => {
        await createOrReplaceFile(notePath, chineseNote);
        await openFileInActiveLeaf(notePath);
    });

    afterEach(async () => {
        await browser.execute(() => {
            for (const notice of Array.from(document.querySelectorAll('.notice'))) (notice as HTMLElement).click();
        });
        // They fade out, and the next test must not take them for its own.
        await browser.waitUntil(() => browser.execute(() => !document.querySelector('.notice')));
        await closeOpenModals();
    });

    after(async () => {
        await deleteFileIfExists(notePath);
        rmSync(outputDir, { recursive: true, force: true });
    });

    it('helps to install Pandoc, and goes on when it is there', async () => {
        await seedSettings({ profileId: 'html', pandocPath: '/nonexistent/pandoc', path: '/nonexistent' });
        await openExportDialog();
        await waitForText('.pem-pandoc-preview-body', 'Pandoc is needed to export.');
        expect(await textOf('.pem-pandoc-preview-body')).not.toContain('ENOENT');

        await seedSettings({ profileId: 'html', pandocPath: '/nonexistent/pandoc' });
        await clickButton('.pem-pandoc-preview-body', 'Check again');
        await waitForStatus('Preview ready');
        await closeOpenModals();

        await seedSettings({ profileId: 'html', path: '/nonexistent' });
        await openPluginSettings();
        await waitForText('.vertical-tab-content', 'Pandoc is needed to export.');
        await waitForText('.vertical-tab-content', 'PDF export needs LaTeX, a free typesetting program.');
    });

    it('makes a Chinese PDF in the font which the user chooses', async () => {
        await seedSettings({ profileId: 'pdf' });
        await openExportDialog();
        await waitForText('.pem-export-simple', 'Font for Chinese');
        await waitForStatus('Preview ready');

        await clickButton('.pem-pandoc-font-picker', undefined);
        await browser.waitUntil(async () => (await fontOptions()).length > 0, {
            timeout: 20_000, timeoutMsg: 'Expected fonts with Chinese characters'
        });
        const options = await fontOptions();
        expect(options.every(({ name }) => !name.includes('DejaVu'))).toBe(true);
        expect(options[0].font).toContain(options[0].name);

        await browser.keys('Noto Sans CJK SC');
        await browser.waitUntil(async () => (await fontOptions())[0]?.name === 'Noto Sans CJK SC');
        await browser.keys('Enter');
        await waitForText('.pem-pandoc-command-preview', 'CJKmainfont=Noto Sans CJK SC');
        expect(await rememberedFonts()).toEqual({ 'zh-Hans': 'Noto Sans CJK SC' });

        await exportAndReadPdf();
        expect(execFileSync('pdffonts', [pdfPath], { encoding: 'utf8' })).toContain('NotoSansCJK');
    });

    it('makes a Chinese PDF with LuaLaTeX if XeLaTeX is missing', async () => {
        for (const name of ['pandoc', 'pdflatex', 'lualatex', 'fc-list']) {
            symlinkSync(execFileSync('which', [name], { encoding: 'utf8' }).trim(), resolve(binDir, name));
        }
        await seedSettings({ profileId: 'pdf', path: binDir });
        await openExportDialog();
        await waitForText('.pem-pandoc-command-preview', '--pdf-engine=lualatex');

        await exportAndReadPdf();
    });

    it('says before the export which characters will be missing, and lets the user change the engine', async () => {
        await createOrReplaceFile(notePath, 'Die $速度 = 5$ 😀\n');
        await seedSettings({ profileId: 'pdf' });
        await openExportDialog();
        await waitForText(warningArea, 'XeLaTeX would lose 😀, 速, 度');
        await waitForStatus('Preview ready');
        await takeScreenshot('notice');

        await clickButton(warningArea, 'Use XeLaTeX');
        await waitForText('.pem-pandoc-command-preview', '--pdf-engine=xelatex');
        await browser.waitUntil(() => browser.execute(
            (query: string) => document.querySelector(`${query} .is-warning`)?.textContent?.includes('速, 度') ?? false,
            warningArea
        ), { timeoutMsg: 'Expected a warning about the lost characters' });
        await waitForStatus('Preview ready');
        await takeScreenshot('warning');

        await clickButton(warningArea, 'Use LuaLaTeX');
        await waitForText('.pem-pandoc-command-preview', '--pdf-engine=lualatex');
    });

    it('sees in the file of a font that it is not made for formulas', async () => {
        await createOrReplaceFile(notePath, '---\nmathfont: Liberation Serif\n---\n\n$x^2$\n');
        await seedSettings({ profileId: 'pdf' });
        await openExportDialog();
        await waitForText(warningArea, 'is not made for formulas');
        await takeScreenshot('mathfont');
    });

    it('offers the engine which a package needs, after LaTeX has said so', async () => {
        await createOrReplaceFile(
            notePath,
            '---\nheader-includes: |\n  \\usepackage{iftex}\n  \\RequireXeTeX\n---\n\nText $速度 = 5$\n'
        );
        await seedSettings({ profileId: 'pdf' });
        await openExportDialog();
        await waitForText('.pem-pandoc-preview-body', 'This export probably needs XeLaTeX.');
        await takeScreenshot('engine');
        await clickButton('.pem-pandoc-preview-body', 'Use XeLaTeX');
        await waitForStatus('Preview ready');
        await waitForText('.pem-pandoc-command-preview', '--pdf-engine=xelatex');
    });
});

/** Only if a developer wants to look at them. */
async function takeScreenshot(name: string): Promise<void> {
    const folder = process.env.E2E_SCREENSHOTS;
    if (folder) await browser.saveScreenshot(resolve(folder, `${name}.png`));
}

async function exportAndReadPdf(): Promise<void> {
    rmSync(pdfPath, { force: true });
    await clickButton('.pem-export-footer', 'Export');
    await waitForText('body', `Exported ${pdfPath}`);
    const text = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
    for (const part of ['中文标题', '第一章', '重点', '代码']) expect(text).toContain(part);
}

async function seedSettings(options: { profileId: string; pandocPath?: string; path?: string }): Promise<void> {
    await browser.execute(async (settings: typeof options, folder: string) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        plugin.settings.pandocExport = {
            ...plugin.settings.pandocExport,
            enabled: true,
            pandocPath: settings.pandocPath ?? '',
            env: settings.path ? { PATH: settings.path } : {},
            pdfFonts: {},
            defaultOutputFolderMode: 'custom',
            customOutputFolder: folder,
            lastExportProfileId: settings.profileId,
            afterExport: 'message',
            showOverwriteConfirmation: false
        };
        await plugin.saveSettings();
    }, options, outputDir);
}

async function openExportDialog(): Promise<void> {
    await browser.execute(() => {
        // @ts-ignore
        app.commands.executeCommandById('pandoc-extended-markdown:pandoc-export');
    });
    await browser.$('.pem-pandoc-preview-pane').waitForExist({ timeout: 20_000 });
}

async function openPluginSettings(): Promise<void> {
    await browser.execute(() => {
        // @ts-ignore
        app.setting.open();
        // @ts-ignore
        app.setting.openTabById('pandoc-extended-markdown');
    });
}

function waitForStatus(status: string) {
    return browser.waitUntil(async () => await textOf('.pem-pandoc-preview-status') === status, {
        timeout: longTimeout, timeoutMsg: `Expected the status ${status}`
    });
}

async function waitForText(selector: string, text: string): Promise<void> {
    let shown = '';
    await browser.waitUntil(async () => (shown = await textOf(selector)).includes(text), { timeout: longTimeout })
        .catch(() => { throw new Error(`Expected “${text}” in ${selector}, but it shows “${shown.slice(0, 500)}”`); });
}

function textOf(selector: string): Promise<string> {
    return browser.execute((query: string) => document.querySelector(query)?.textContent ?? '', selector);
}

/** Clicks the button with this text, or the first one. */
async function clickButton(selector: string, text?: string): Promise<void> {
    await browser.execute((query: string, label?: string) => {
        const buttons = Array.from(document.querySelectorAll(`${query} button`)) as HTMLButtonElement[];
        const button = label ? buttons.find(item => item.textContent === label) : buttons[0];
        if (!button) throw new Error(`Button not found: ${label}`);
        button.click();
    }, selector, text);
}

function fontOptions(): Promise<Array<{ name: string; font: string }>> {
    return browser.execute(() => (Array.from(document.querySelectorAll('.pem-pandoc-font-picker-row')) as HTMLElement[])
        .map(row => ({
            name: row.querySelector('.pem-pandoc-font-picker-name')?.textContent ?? '',
            font: getComputedStyle(row).fontFamily
        })));
}

function rememberedFonts(): Promise<Record<string, string>> {
    return browser.execute(() => {
        // @ts-ignore
        return app.plugins.plugins['pandoc-extended-markdown'].settings.pandocExport.pdfFonts;
    });
}
