import { browser, expect } from '@wdio/globals';

/** Fenced divs and definition lists in quotes, list items, and footnotes. */
describe('Blocks in containers in reading mode', () => {
    before(async () => {
        await browser.execute(async () => {
            // @ts-ignore
            const { plugins } = app;
            if (!plugins.plugins['pandoc-extended-markdown']) {
                await plugins.enablePlugin('pandoc-extended-markdown');
            }
        });
    });

    async function open(path: string, content: string): Promise<void> {
        await browser.execute(async (notePath, text) => {
            // @ts-ignore
            const { vault, workspace } = app;
            const existing = vault.getAbstractFileByPath(notePath);
            const file = existing ?? await vault.create(notePath, text);
            if (existing) {
                await vault.modify(existing, text);
            }
            await workspace.getLeaf().openFile(file, { state: { mode: 'preview' } });
        }, path, content);
    }

    /** Get each container with the blocks in it, as their tags and own text. */
    async function getBlocks(selector: string): Promise<string[]> {
        return browser.execute(query => {
            // @ts-ignore
            const root: HTMLElement = app.workspace.getLeaf().view.contentEl;
            return Array.from(root.querySelectorAll(`.markdown-preview-view ${query}`), element =>
                Array.from(element.querySelectorAll('.pem-fenced-div-title, .pem-fenced-div-content > p, dt, dd'))
                    .map(block => `${block.tagName} ${block.textContent?.trim()}`).join('|'));
        }, selector);
    }

    async function waitForBlocks(selector: string, blocks: string[]): Promise<void> {
        let shown: string[] = [];
        await browser.waitUntil(async () => {
            shown = await getBlocks(selector);
            return JSON.stringify(shown) === JSON.stringify(blocks);
        }, { timeout: 8000 }).catch(() => undefined);
        expect(shown).toEqual(blocks);
    }

    const NOTE = [
        '> ::: note', '> in a quote', '> :::', '',
        '1. item', '', '   ::: tip', '   Term', '   :   Text', '   :::', '',
        'text[^n]', '',
        '[^n]: footnote', '', '    ::: warning', '    in a footnote', '    :::'
    ].join('\n');

    it('shows them where they are in the source', async () => {
        await open('container-blocks.md', NOTE);

        await waitForBlocks('blockquote', ['DIV Note|P in a quote']);
        await waitForBlocks('.el-ol > ol > li', ['DIV Tip|DT Term|DD Text']);
        await waitForBlocks('section.footnotes li', ['DIV Warning|P in a footnote']);
    });

    it('follows edits', async () => {
        await open('container-blocks.md', NOTE);
        await open('container-blocks.md', NOTE.replace('in a quote', 'changed').replace('::: tip', '::: hint'));

        await waitForBlocks('blockquote', ['DIV Note|P changed']);
        await waitForBlocks('.el-ol > ol > li', ['DIV Hint|DT Term|DD Text']);

        await open('container-blocks.md', NOTE.replace('> ::: note\n', ''));
        await waitForBlocks('blockquote', ['']);
        await waitForBlocks('.el-ol > ol > li', ['DIV Tip|DT Term|DD Text']);
    });

    it('checks the tasks in them', async () => {
        const path = 'container-tasks.md';
        await open(path, '- [ ] a\n\n  ::: note\n  - [ ] b\n  - [ ] c\n  :::');
        await waitForBlocks('.el-ul > ul > li', ['DIV Note']);
        await browser.execute(() => {
            // @ts-ignore
            const root: HTMLElement = app.workspace.getLeaf().view.contentEl;
            root.querySelectorAll<HTMLElement>('.pem-fenced-div input')[1].click();
        });
        const read = async (): Promise<string> => browser.execute(async notePath => {
            // @ts-ignore
            const { vault } = app;
            return vault.read(vault.getAbstractFileByPath(notePath)) as Promise<string>;
        }, path);
        await browser.waitUntil(async () => (await read()).includes('[x]'), { timeout: 5000 });
        expect(await read()).toBe('- [ ] a\n\n  ::: note\n  - [ ] b\n  - [x] c\n  :::');
    });
});
