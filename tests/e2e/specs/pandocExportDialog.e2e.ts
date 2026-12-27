import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs';
import { resolve } from 'path';

import {
    chooseFileType,
    clickInExportDialog,
    getExportDialogState,
    hasExportDialog,
    openExportDialog,
    runExportCommand,
    showAllOptions,
    showSimpleOptions,
    submitPresetName,
    toggleOption,
    typeInExportDialog,
    typeOutputName,
    waitForExportDialog,
    waitForExportDialogState,
    waitForPreview
} from '../helpers/exportDialogUi';
import { closeOpenModals, getPersistedProfiles } from '../helpers/pandocPresetUi';
import { deleteFileIfExists } from '../helpers/pandocSyntaxParity';

const outputDir = resolve('tests/e2e/.tmp/pandoc-export-dialog');
const notePath = 'pandoc-export-dialog.md';
const note = '---\ntitle: 有界性\n---\n\n# 引言\n\n连续函数在闭区间上有界。\n\n# 证明\n\n- 第一步\n- 第二步\n';
const SIZES = [{ width: 1024, height: 767 }, { width: 1440, height: 900 }];
const TILES = ['word', 'pdf', 'web', 'slides'] as const;

describe('Pandoc export dialog', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
        rmSync(outputDir, { recursive: true, force: true });
        mkdirSync(outputDir, { recursive: true });
    });

    beforeEach(async () => {
        await seedSettings();
        await openExportDialog(notePath, note);
    });

    afterEach(async () => {
        await closeOpenModals();
    });

    after(async () => {
        await browser.sendCommand('Emulation.clearDeviceMetricsOverride', {});
        await deleteFileIfExists(notePath);
        rmSync(outputDir, { recursive: true, force: true });
    });

    for (const { width, height } of SIZES) {
        it(`always shows Export and where the file goes at ${width}x${height}`, async () => {
            await resizePage(width, height);
            for (const tile of TILES) {
                await chooseFileType(tile);
                await showSimpleOptions();
                expect(await hiddenControls()).toEqual([]);
                await showAllOptions();
                expect(await hiddenControls()).toEqual([]);
            }
            // A long message must not push them out either.
            await typeOutputName('a/b');
            await clickInExportDialog('Export');
            await waitForExportDialogState(({ strip }) => strip.length > 0, 'the bar above the footer');
            expect(await hiddenControls()).toEqual([]);
        });
    }

    it('makes all three kinds of slides from a Chinese note', async function () {
        if (!hasPrograms('pandoc', 'xelatex', 'pdftotext')) this.skip();
        await chooseFileType('slides');
        await waitForPreview();
        expect(await getExportDialogState()).toMatchObject({ extension: '.pptx' });

        await chooseKindOfSlides('Web slides');
        await waitForPreview();
        expect(await getExportDialogState()).toMatchObject({ extension: '.html' });

        await chooseKindOfSlides('PDF slides');
        await waitForPreview();
        expect((await getExportDialogState()).command).toMatch(/-t beamer .*CJKmainfont=/);
        await clickInExportDialog('Export');
        await waitForExportDialog(false);

        const pdfPath = resolve(outputDir, 'pandoc-export-dialog.pdf');
        const text = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
        for (const part of ['有界性', '引言', '连续函数', '第二步']) expect(text).toContain(part);
        expect(execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' })).toMatch(/Pages:\s+3/);

        // The next export starts with the same kind.
        await runExportCommand();
        await chooseFileType('word');
        await chooseFileType('slides');
        expect((await getExportDialogState()).command).toContain('-t beamer');
    });

    it('draws formulas of web pages like Obsidian, with nothing to load', async function () {
        if (!hasPrograms('pandoc')) this.skip();
        await closeOpenModals();
        await openExportDialog(notePath, 'A $x^2$ and $\\ce{H2O}$.\n\n$$\\int_0^1 x\\,dx \\tag{1}$$\n');
        await chooseFileType('web');
        await waitForPreview();
        await clickInExportDialog('Export');
        await waitForExportDialog(false);

        const html = readFileSync(resolve(outputDir, 'pandoc-export-dialog.html'), 'utf8');
        expect(html.match(/<mjx-container/g)).toHaveLength(3);
        expect(html).toContain('data:font/woff');
        expect(html).not.toMatch(/app:\/\/|<script|<math|class=\"math|https?:\/\/(?!www\.w3\.org)/);
    });

    it('shows the same values as plain options and as options of Pandoc', async () => {
        await chooseFileType('pdf');
        await select('Paper size', 'A4');
        await showAllOptions('layout');
        expect(await selectedText('Paper size')).toBe('A4');
        await typeInExportDialog('Page margins', '3.5cm');

        await showSimpleOptions();
        expect(await selectedText('Margins')).toBe('Custom: 3.5cm');
        await toggleOption('Table of contents');
        const { command } = await getExportDialogState();
        expect(command).toContain('--variable=papersize=a4');
        expect(command).toContain('--variable=geometry:margin=3.5cm');
        expect(command).toContain('--toc');
    });

    it('switches an option again and again without a click elsewhere', async () => {
        await chooseFileType('web');
        await showAllOptions();
        const label = 'Everything in one file';
        for (const isOn of [false, true, false, true]) {
            await browser.$(`.pem-export-list .checkbox-container:has(input[aria-label="${label}"])`).click();
            expect(await browser.$(`.pem-export-list input[aria-label="${label}"]`).isSelected()).toBe(isOn);
            expect((await getExportDialogState()).command.includes('--embed-resources')).toBe(isOn);
        }
    });

    it('shows the tools of a field and suggests variables without its line being open', async () => {
        await showAllOptions('images');
        const field = '.pem-export-option[data-option^="--resource-path"]';
        const tool = browser.$(`${field} [aria-label="Choose a folder"]`);
        expect(await tool.isDisplayed()).toBe(false);
        await browser.$(`${field} .pem-pandoc-string-display`).click();
        expect(await tool.isDisplayed()).toBe(true);
        expect(await browser.$('.pem-export-option.is-open').isExisting()).toBe(false);

        await browser.keys('$vaultD'.split(''));
        const suggestion = browser.$(`${field} .pem-pandoc-variable-suggestion`);
        await suggestion.waitForDisplayed();
        await browser.keys('Escape');
        await suggestion.waitForExist({ reverse: true });
        expect(await hasExportDialog()).toBe(true);
        await browser.$(`${field} [aria-label="Insert a variable"]`).click();
        await suggestion.waitForDisplayed();
        await suggestion.click();
        expect(await browser.$(`${field} input`).getValue()).toContain('${');
    });

    it('is used with the keyboard, and Escape closes one thing at a time', async () => {
        await showAllOptions();
        await focus('input[aria-label="Search all options"]');
        await browser.keys('--dpi=300'.split(''));
        await browser.keys('Enter');
        await browser.waitUntil(async () => await focusedLabel() === 'Pixels per inch');
        await showAllOptions();
        expect((await getExportDialogState()).command).toContain('--dpi=300');

        await clickInExportDialog('Pixels per inch', '.pem-export-option-name');
        await browser.$('.pem-export-option.is-open').waitForExist();
        await focus('.pem-export-option.is-open input');
        await browser.keys('Escape');
        await browser.$('.pem-export-option.is-open').waitForExist({ reverse: true });

        await focus('input[aria-label="Search all options"]');
        await browser.keys('margin'.split(''));
        await browser.keys('Escape');
        expect(await browser.$('input[aria-label="Search all options"]').getValue()).toBe('');

        await clickInExportDialog('Save as preset…');
        await browser.keys('Escape');
        await browser.$('.pem-export-presets input').waitForExist({ reverse: true });
        expect(await hasExportDialog()).toBe(true);
        expect(await browser.$('.pem-pandoc-question-modal').isExisting()).toBe(false);
    });

    it('keeps the focus inside while Tab goes around, so that keys do not reach the note', async () => {
        const isInside = () => browser.execute(() => document.activeElement?.closest('.pem-export-modal') !== null);
        await focus('.pem-export-footer button.mod-cta');
        for (let count = 0; count < 4; count += 1) {
            await browser.keys('Tab');
            expect(await isInside()).toBe(true);
        }
        for (let count = 0; count < 8; count += 1) {
            await browser.keys(['Shift', 'Tab']);
            expect(await isInside()).toBe(true);
        }
    });

    it('remembers the preset of each type of file', async () => {
        await toggleOption('Numbered headings');
        await clickInExportDialog('Save as preset…');
        await submitPresetName('Lab report');
        await browser.waitUntil(async () => (await getPersistedProfiles()).some(({ name }) => name === 'Lab report'));
        await typeOutputName('First');
        await clickInExportDialog('Export');
        await waitForExportDialog(false);
        expect(existsSync(resolve(outputDir, 'First.docx'))).toBe(true);

        await runExportCommand();
        expect(await getExportDialogState()).toMatchObject({
            tile: 'word', preset: 'Lab report', name: 'pandoc-export-dialog'
        });
        await chooseFileType('web');
        expect((await getExportDialogState()).presets).toEqual([]);
        await chooseFileType('word');
        expect((await getExportDialogState()).preset).toBe('Lab report');
    });

    it('stays open after an export which has failed, and says why', async function () {
        if (!hasPrograms('pandoc')) this.skip();
        await showAllOptions('layout');
        await typeInExportDialog('Look like another file', 'missing.docx');
        await clickInExportDialog('Export');
        await waitForExportDialogState(({ strip }) => strip.includes('missing.docx'), 'the reason above the footer');

        await clickInExportDialog('Close message');
        expect((await getExportDialogState()).strip).toBe('');
        await typeInExportDialog('Look like another file', '');
        await clickInExportDialog('Export');
        await waitForExportDialog(false);
        expect(existsSync(resolve(outputDir, 'pandoc-export-dialog.docx'))).toBe(true);
    });
});

/** The built-in presets as they are after the installation. */
async function seedSettings(): Promise<void> {
    await browser.execute(async (folder: string) => {
        // @ts-ignore
        const { plugins } = app.plugins;
        const plugin = plugins['pandoc-extended-markdown'];
        await plugin.saveData({
            ...plugin.settings,
            pandocExport: {
                enabled: true, afterExport: 'message', showOverwriteConfirmation: false,
                defaultOutputFolderMode: 'custom', customOutputFolder: folder
            }
        });
        await plugin.loadSettings();
    }, outputDir);
}

/** The names of controls which are not inside of the window, or are below something else. */
async function hiddenControls(): Promise<string[]> {
    return browser.execute(() => {
        const controls = ['.pem-export-tile', '.pem-export-name', '.pem-export-folder', '.pem-export-footer .mod-cta']
            .flatMap(selector => Array.from(document.querySelectorAll<HTMLElement>(selector)));
        return controls.filter(control => {
            const { left, top, width, height } = control.getBoundingClientRect();
            const shown = document.elementFromPoint(left + width / 2, top + height / 2);
            return !shown || !control.contains(shown);
        }).map(({ className }) => className);
    });
}

/** The page gets the size without the window, which cannot be larger than the screen of the invisible desktop. */
async function resizePage(width: number, height: number): Promise<void> {
    await browser.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 0, mobile: false });
    await browser.waitUntil(() => browser.execute((size: number) => window.innerWidth === size, width),
        { timeoutMsg: `Expected a page of ${width}x${height}` });
}

async function chooseKindOfSlides(name: string): Promise<void> {
    await browser.execute((text: string) => {
        const kinds = Array.from(document.querySelectorAll<HTMLElement>('.pem-export-kind'));
        kinds.find(kind => kind.querySelector('.pem-export-kind-name')?.textContent === text)!.querySelector('input')!.click();
    }, name);
}

async function select(label: string, text: string): Promise<void> {
    await browser.$(`.pem-export-modal select[aria-label="${label}"]`).selectByVisibleText(text);
}

async function selectedText(label: string): Promise<string | undefined> {
    return browser.execute((name: string) => document.querySelector<HTMLSelectElement>(
        `.pem-export-modal select[aria-label="${name}"]`)?.selectedOptions[0]?.text, label);
}

async function focus(selector: string): Promise<void> {
    await browser.execute((target: string) =>
        document.querySelector<HTMLElement>(`.pem-export-modal ${target}`)!.focus(), selector);
}

async function focusedLabel(): Promise<string | null | undefined> {
    return browser.execute(() => document.activeElement?.getAttribute('aria-label'));
}

function hasPrograms(...names: string[]): boolean {
    try {
        names.forEach(name => execFileSync('which', [name], { stdio: 'ignore' }));
        return true;
    } catch {
        return false;
    }
}
