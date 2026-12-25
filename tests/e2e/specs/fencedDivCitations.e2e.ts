import { browser, expect } from '@wdio/globals';

const PATH = 'fenced-div-citations.md';
const DIVS = [
    '::: {.theorem #thm title="Theorem &"}', 'a', ':::', '', '::: {.lemma #lem title="Lemma &"}', 'b', ':::', ''
];
const CITATIONS = [
    ['见[@thm]，见@thm', '见Theorem 1，见@thm'],
    ['[see *x* @thm, p. 3; also @lem]', 'see x Theorem 1, p. 3; also Lemma 1'],
    ['@thm [p. 3; @lem] and [@thm;@lem]', 'Theorem 1, p. 3; Lemma 1 and Theorem 1; Lemma 1'],
    ['[@thm; @doe] and [@thm and @doe]', '[@thm; @doe] and Theorem 1 and @doe']
];
const SOURCE = CITATIONS.map(([source]) => source);
const SHOWN = CITATIONS.map(([, shown]) => shown);

/** Citations of fenced divs with other text or several keys, like those which Pandoc exports. */
describe('Citations of fenced divs', () => {
    before(async () => {
        await browser.execute(async () => {
            // @ts-ignore
            const { plugins } = app;
            if (!plugins.plugins['pandoc-extended-markdown']) {
                await plugins.enablePlugin('pandoc-extended-markdown');
            }
        });
    });

    async function open(lines: string[], mode: 'preview' | 'source'): Promise<void> {
        await browser.execute(async (path, text, viewMode) => {
            // @ts-ignore
            const { vault, workspace } = app;
            const existing = vault.getAbstractFileByPath(path);
            const file = existing ?? await vault.create(path, text);
            if (existing) {
                await vault.modify(existing, text);
            }
            const leaf = workspace.getLeaf();
            await leaf.openFile(file, { state: { mode: viewMode, source: false } });
            leaf.view.editor.setCursor(0, 0);
        }, PATH, lines.join('\n'), mode);
    }

    /** Get the paragraphs after the divs. */
    async function getParagraphs(selector: string): Promise<string[]> {
        return browser.execute((query, count) => {
            // @ts-ignore
            const root: HTMLElement = app.workspace.getLeaf().view.contentEl;
            return Array.from(root.querySelectorAll(query), element =>
                element.textContent?.replace(/\u200b/g, '').trim() ?? '').filter(Boolean).slice(-count);
        }, selector, CITATIONS.length);
    }

    async function waitForParagraphs(selector: string, expected: string[]): Promise<void> {
        await browser.waitUntil(async () =>
            JSON.stringify(await getParagraphs(selector)) === JSON.stringify(expected),
        { timeout: 8000 }).catch(() => undefined);
        expect(await getParagraphs(selector)).toEqual(expected);
    }

    const PREVIEW = '.markdown-reading-view .el-p > p';
    const EDITOR = '.cm-line';
    const getNote = (divs: string[]): string[] => [...divs, ...SOURCE.flatMap(line => [line, ''])];

    it('shows their text in reading mode, and follows edits of the divs', async () => {
        await open(getNote(DIVS), 'preview');
        await waitForParagraphs(PREVIEW, SHOWN);

        await open(getNote(DIVS.slice(0, 4)), 'preview');
        await waitForParagraphs(PREVIEW, [
            SHOWN[0], '[see x @thm, p. 3; also @lem]', '@thm [p. 3; @lem] and [@thm;@lem]', SHOWN[3]
        ]);

        await open(getNote(DIVS), 'preview');
        await waitForParagraphs(PREVIEW, SHOWN);
    });

    it('shows their text in live preview, and their source at the cursor', async () => {
        await open(getNote(DIVS), 'source');
        await waitForParagraphs(EDITOR, SHOWN);

        await browser.execute((line: number) => {
            // @ts-ignore
            app.workspace.getLeaf().view.editor.setCursor(line, 2);
        }, DIVS.length + 2);
        await waitForParagraphs(EDITOR, [SHOWN[0], SOURCE[1], SHOWN[2], SHOWN[3]]);
    });

    it('does not style their text like links in live preview', async () => {
        await open([...DIVS, '[see @thm, p. 3] text', '', 'Term [see @thm]', '', ':   Definition'], 'source');
        await browser.waitUntil(async () => (await getParagraphs(EDITOR)).includes('see Theorem 1, p. 3 text'));

        const colors = await browser.execute(() => {
            // @ts-ignore
            const root: HTMLElement = app.workspace.getLeaf().view.contentEl;
            return Array.from(root.querySelectorAll('.cm-line'))
                .filter(line => line.textContent?.includes('see '))
                .map(line => {
                    const text = Array.from(line.querySelectorAll('.pem-styled-text'))
                        .find(element => element.textContent?.startsWith('see '));
                    return text && getComputedStyle(text).color === getComputedStyle(line).color;
                });
        });
        expect(colors).toEqual([true, true]);
    });
});
