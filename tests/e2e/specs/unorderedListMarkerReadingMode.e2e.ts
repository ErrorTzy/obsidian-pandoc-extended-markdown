import { browser, expect } from '@wdio/globals';

const join = (...blocks: string[]): string => blocks.join('\n\n');

async function write(path: string, text: string): Promise<void> {
    await browser.execute(async (notePath, content) => {
        // @ts-ignore
        const { vault } = app;
        const file = vault.getAbstractFileByPath(notePath);
        await (file ? vault.modify(file, content) : vault.create(notePath, content));
    }, path, text);
}

async function open(path: string, text: string): Promise<void> {
    await write(path, text);
    await browser.execute(async notePath => {
        // @ts-ignore
        const { vault, workspace } = app;
        await workspace.getLeaf()
            .openFile(vault.getAbstractFileByPath(notePath), { state: { mode: 'preview' } });
    }, path);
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
}

/** Wait until the items of unordered lists have the given shapes, in front of their first letters. */
async function expectMarkers(expected: string): Promise<void> {
    const read = (): Promise<string> => browser.execute(() => {
        const shapes: Record<string, string> = { disc: '-', square: '+', circle: '*' };
        // @ts-ignore
        const root = app.workspace.getLeaf().view.containerEl.querySelector('.markdown-reading-view');
        return Array.from(root.querySelectorAll('ul > li') as NodeListOf<HTMLElement>, item => {
            const isStyled = item.classList.contains('pem-unordered-list-marker');
            const shape = isStyled ? shapes[getComputedStyle(item).listStyleType] : '?';
            return `${shape}${item.textContent?.trim().charAt(0)}`;
        }).join(' ');
    });
    await browser.waitUntil(async () => await read() === expected, { timeout: 3000 })
        .catch(() => undefined);
    expect(await read()).toBe(expected);
}

describe('Unordered list markers in Reading mode', () => {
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

    it('shows the marker of each list', async () => {
        await open('markers-lists.md', '- a\n- b\n\ntext\n\n* c\n* d');
        await expectMarkers('-a -b *c *d');
        await open('markers-more-lists.md', join('* a', 'text', '- b', 'text', '+ c'));
        await expectMarkers('*a -b +c');
    });

    it('finds the markers in other blocks', async () => {
        await open('markers-blocks.md', join(
            '```\n- x\n```', '* a[^1]', '1. x\n    - b\n    + c', '- [ ] d\n    * [x] e',
            '> [!note]\n> text\n> + f\n>\n> * g', '[^1]: note\n\n    + n', '::: note', '- h', ':::',
            'Term\n:   * i\n    * j', '+-----+\n| + k |\n+-----+', '* 1. + l'
        ));
        await expectMarkers('*a -b +c -d *e +f *g -h *i *j +k *l +l +n');
    });

    it('follows edits of the markers alone, also in an embedded note', async () => {
        await write('markers-inner.md', join('* x', 'text', '- y'));
        await open('markers-edit.md', join('- a', '![[markers-inner]]', '+ b'));
        await expectMarkers('-a *x -y +b');
        await edit(join('* a', '![[markers-inner]]', '- b'));
        await expectMarkers('*a *x -y -b');
        await write('markers-inner.md', join('+ x', 'text', '* y'));
        await expectMarkers('*a +x *y -b');
    });
});
