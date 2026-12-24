import { browser, expect } from '@wdio/globals';

import { ensureActiveFileReadingMode } from '../helpers/readingMode';

const join = (...blocks: string[]): string => blocks.join('\n\n');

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

/** Get the text of the paragraphs and items, with code in backticks. */
async function getTexts(): Promise<string[]> {
    return browser.execute(() => {
        // @ts-ignore
        const root = app.workspace.getLeaf().view.containerEl
            .querySelector('.markdown-reading-view .markdown-preview-sizer') as HTMLElement;
        return Array.from(root.querySelectorAll<HTMLElement>('p, li, dt'))
            .filter(element => !element.querySelector('p, li, dt'))
            .map(element => {
                const copy = element.cloneNode(true) as HTMLElement;
                copy.querySelectorAll('code').forEach(code => code.replaceWith(`\`${code.textContent}\``));
                return copy.textContent?.replace(/\s+/g, ' ').trim() ?? '';
            });
    });
}

describe('Custom labels in Reading mode', () => {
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

    it('keeps the content of items', async () => {
        await openInReadingMode('label-content.md', join(
            '{::P(#a)} has `code`, *one*, and [[link]]\n{::P(#b)} $x$ {::P(#a)}', '- {::P(#c)} `y`\n- z'));
        expect((await getTexts()).slice(0, 1)).toEqual(['(P1) has `code`, one, and link']);
        expect((await getTexts()).slice(2)).toEqual(['(P3) `y`', 'z']);
        const counts = await browser.execute(() => {
            const root = document.querySelector('.markdown-reading-view .markdown-preview-sizer') as HTMLElement;
            return ['p > em', 'a.internal-link', '.math', 'p.pem-custom-label-item']
                .map(selector => root.querySelectorAll(selector).length);
        });
        expect(counts).toEqual([1, 1, 1, 2]);
    });

    it('numbers items by the source, wherever they are', async () => {
        await openInReadingMode('label-containers.md', join(
            'see {::P(#d)}', '```\n{::P(#z)} code\n```', '- {::P(#a)} item', '> ::: note\n> {::P(#b)} div\n> :::',
            'Term\n:   {::P(#c)} definition', '{::P(#d)} end'));
        expect(await getTexts()).toEqual(
            ['see (P4)', '(P1) item', '(P2) div', 'Term', '(P3) definition', '(P4) end']);
    });

    it('shows the same numbers after an edit as in a new note', async () => {
        await openInReadingMode('label-edit.md', join('see {::P(#c)}', '{::P(#a)} x', '- {::P(#b)} y', '{::P(#c)} z'));
        await ensureActiveFileReadingMode();
        expect(await getTexts()).toEqual(['see (P3)', '(P1) x', '(P2) y', '(P3) z']);

        await edit(join('see {::P(#c)}', '{::P(#n)} new', '{::P(#a)} x', '- {::P(#b)} y', '{::P(#c)} z'));
        expect(await getTexts()).toEqual(['see (P4)', '(P1) new', '(P2) x', '(P3) y', '(P4) z']);

        await edit(join('see {::P(#c)}', '- {::P(#b)} y'));
        expect(await getTexts()).toEqual(['see {::P(#c)}', '(P1) y']);

        await edit(join('see {::P(#c)}', '- {::P(#b)} y', '{::P(#c)} z'));
        expect(await getTexts()).toEqual(['see (P2)', '(P1) y', '(P2) z']);
    });
});
