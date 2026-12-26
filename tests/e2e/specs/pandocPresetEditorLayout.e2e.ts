import { browser, expect } from '@wdio/globals';

import { showAllOptions, typeInExportDialog } from '../helpers/exportDialogUi';
import { closeOpenModals, defaultHtmlProfile, seedPandocExportSettings } from '../helpers/pandocPresetUi';
import { getPresetEditorState, openPresetEditor } from '../helpers/presetEditorUi';

const FOLDER = '.pem-preset-editor input[aria-label="Image folders"]';
const LONG_PATH = `/tmp/${'a-long-chain-of-folders/'.repeat(5)}final-folder`;

describe('The layout of the preset editor', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
    });

    beforeEach(async () => {
        await seedPandocExportSettings([defaultHtmlProfile()]);
    });

    afterEach(async () => {
        await closeOpenModals();
    });

    it('looks like the export dialog, and fits into the window', async () => {
        await openPresetEditor();
        const simple = await getLayout();
        expect(simple).toMatchObject({ fits: true, tooWide: [], views: ['Simple', 'All options'] });
        expect(Math.abs(simple.listHeight - simple.sideHeight)).toBeLessThanOrEqual(1);

        await showAllOptions('images');
        expect(await getLayout()).toMatchObject({ fits: true, tooWide: [] });
        expect((await getPresetEditorState()).problems).toEqual([]);
    });

    it('shows the values of variables until a field is used, and then suggests them', async () => {
        await openPresetEditor();
        await showAllOptions('images');
        const shown = await getFolder();
        expect(shown).not.toContain('${');
        await clickField();
        expect(await getFolder()).toBe('${currentDir}');
        await leaveField();
        expect(await getFolder()).toBe(shown);

        await typeInExportDialog('Image folders', '$');
        await browser.waitUntil(async () => (await getSuggestions())['${currentDir}'] === shown);
        await browser.keys('Escape');
        await browser.waitUntil(async () => Object.keys(await getSuggestions()).length === 0);
        expect(await browser.$('.pem-preset-editor').isExisting()).toBe(true);
    });

    it('suggests variables of the system after the user opts in', async () => {
        await browser.execute(() => {
            // @ts-ignore
            app.plugins.plugins['pandoc-extended-markdown'].settings.pandocExport.suggestRuntimeEnvVariables = true;
        });
        await openPresetEditor();
        await showAllOptions('images');
        await typeInExportDialog('Image folders', '${H');
        await browser.waitUntil(async () => '${HOME}' in await getSuggestions());
    });

    it('shows the end of a long path, and that its start is hidden', async () => {
        await openPresetEditor();
        await showAllOptions('images');
        await typeInExportDialog('Image folders', LONG_PATH);
        await leaveField();
        await browser.waitUntil(async () => (await getOverflow()).indicator === 'flex');
        const { indicatorText, left, right } = await getOverflow();
        expect(indicatorText).toContain('...');
        expect(left).toBeLessThan(0);
        expect(right).toBeGreaterThanOrEqual(-1);

        await clickField();
        expect((await getOverflow()).indicator).toBe('none');
    });
});

function getLayout() {
    return browser.execute(() => {
        const editor = document.querySelector<HTMLElement>('.pem-preset-editor')!;
        const { bottom, right } = editor.getBoundingClientRect();
        const parts = ['.modal-content', '.pem-preset-rows', '.pem-export-options', '.pem-export-options-body'];
        const height = (selector: string) => editor.querySelector(selector)!.getBoundingClientRect().height;

        return {
            fits: bottom <= window.innerHeight && right <= window.innerWidth,
            tooWide: parts.filter(selector => {
                const element = editor.querySelector(selector)!;
                return element.scrollWidth > element.clientWidth + 1;
            }),
            views: Array.from(editor.querySelectorAll('.pem-export-views button'), button => button.textContent),
            listHeight: height('.pem-preset-list'),
            sideHeight: height('.pem-preset-side')
        };
    });
}

function getFolder(): Promise<string> {
    return browser.execute((selector: string) => document.querySelector<HTMLInputElement>(selector)!.value, FOLDER);
}

/** Until the field is used, its value is shown on top of it. */
async function clickField(): Promise<void> {
    await browser.$(FOLDER).parentElement().$('.pem-pandoc-string-display').click();
}

function leaveField(): Promise<void> {
    return browser.execute((selector: string) => document.querySelector<HTMLInputElement>(selector)!.blur(), FOLDER);
}

function getSuggestions(): Promise<Record<string, string>> {
    return browser.execute(() => Object.fromEntries(Array.from(
        document.querySelectorAll('.pem-preset-editor .pem-pandoc-variable-suggestion'),
        item => [
            item.querySelector('.pem-pandoc-variable-suggestion-name')?.textContent ?? '',
            item.querySelector('.pem-pandoc-variable-suggestion-value')?.textContent ?? ''
        ]
    )));
}

/** Where the text of the field starts and ends, from its left and right edge. */
function getOverflow() {
    return browser.execute((selector: string) => {
        const frame = document.querySelector(selector)!.closest('.pem-pandoc-string-input-frame')!;
        const text = frame.querySelector('.pem-pandoc-string-display-content')!.getBoundingClientRect();
        const field = frame.getBoundingClientRect();
        const indicator = window.getComputedStyle(frame, '::before');

        return {
            indicator: indicator.display,
            indicatorText: indicator.content,
            left: text.left - field.left,
            right: field.right - text.right
        };
    }, FOLDER);
}
