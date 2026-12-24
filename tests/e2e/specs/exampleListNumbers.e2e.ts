import { browser, expect } from '@wdio/globals';

import { ensureActiveFileReadingMode } from '../helpers/readingMode';

const join = (...blocks: string[]): string => blocks.join('\n\n');
const PIPE = '| h | i |\n|---|---|\n| (@a) y *k* | z |\n\nTable: Cap';
const GRID = '+----------+-----+\n| (@d) y   | z   |\n+----------+-----+';

/** Open a new note, without showing it in the editor first. */
async function openInReadingMode(path: string, text: string): Promise<void> {
    await browser.execute(async (notePath, content) => {
        // @ts-ignore
        const { vault, workspace } = app;
        const existing = vault.getAbstractFileByPath(notePath);
        if (existing) {
            await vault.delete(existing);
        }
        const file = await vault.create(notePath, content);
        await workspace.getLeaf().openFile(file, { state: { mode: 'preview' } });
    }, path, text);
    await browser.pause(700);
}

/** Change a note in the editor, and show it in reading mode again. */
async function edit(text: string): Promise<void> {
    await browser.execute(async content => {
        // @ts-ignore
        const leaf = app.workspace.getLeaf();
        const setMode = (mode: string) => leaf.setViewState({
            type: 'markdown', state: { ...leaf.getViewState().state, mode, source: false }
        });
        await setMode('source');
        leaf.view.editor.setValue(content);
        await setMode('preview');
    }, text);
    await browser.pause(700);
}

/** Get the text of the paragraphs, items, and cells, with the numbers of examples in braces. */
async function getTexts(): Promise<string[]> {
    return browser.execute(() => {
        // @ts-ignore
        const root = app.workspace.getLeaf().view.containerEl
            .querySelector('.markdown-reading-view .markdown-preview-sizer') as HTMLElement;
        return Array.from(root.querySelectorAll<HTMLElement>('p, li, td'))
            .filter(element => !element.querySelector('p, li, td'))
            .map(element => {
                const number = element.dataset.exampleNumber;
                return `${number ? `{${number}} ` : ''}${element.textContent?.trim()}`;
            });
    });
}

describe('Example numbers in Reading mode', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
        await browser.execute(async () => {
            // @ts-ignore
            const { plugins } = app;
            if (!plugins.plugins['pandoc-extended-markdown']) {
                await plugins.enablePlugin('pandoc-extended-markdown');
            }
        });
    });

    it('does not count the text of a table cell which the hidden editor renders', async () => {
        const expected = ['{1} x', '(@a) y k', 'z', '{2} y'];
        for (let run = 0; run < 6; run++) {
            await openInReadingMode(`example-cells-${run}.md`, join('(@b) x', PIPE, '(@c) y'));
            expect(await getTexts()).toEqual(expected);
        }
    });

    it('counts the examples in the cells of a grid table', async () => {
        await openInReadingMode('example-grid.md', join('(@b) x', GRID, '(@c) y (@d)'));
        expect(await getTexts()).toEqual(['{1} x', '{2} y', 'z', '{3} y (2)']);
    });

    it('shows the same numbers after an edit as in a new note', async () => {
        await openInReadingMode('example-edit.md', join('see (@c)', '(@a) x', '(@b) y', '(@c) z'));
        await ensureActiveFileReadingMode();
        expect(await getTexts()).toEqual(['see (3)', '{1} x', '{2} y', '{3} z']);

        await edit(join('see (@c)', '(@a) x', '(@b) changed', '(@c) z'));
        expect(await getTexts()).toEqual(['see (3)', '{1} x', '{2} changed', '{3} z']);

        await edit(join('see (@c)', '(@) new', '(@a) x', '(@c) z'));
        expect(await getTexts()).toEqual(['see (3)', '{1} new', '{2} x', '{3} z']);

        await edit(join('see (@c)', '(@c) z'));
        expect(await getTexts()).toEqual(['see (1)', '{1} z']);
    });
});
