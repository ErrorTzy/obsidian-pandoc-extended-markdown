import { browser, expect } from '@wdio/globals';

interface TestApp {
    vault: {
        create(path: string, content: string): Promise<unknown>;
        getAbstractFileByPath(path: string): unknown;
        modify(file: unknown, content: string): Promise<void>;
    };
    workspace: {
        getLeaf(): {
            setViewState(state: unknown): Promise<void>;
            view: { contentEl: HTMLElement };
        };
    };
}

interface ShownNote {
    /** The text of each element which the selector matches. */
    texts: string[];
    /** Changes of the content after it was complete. */
    laterChanges: number;
}

/** Open the first note, wait until it shows a text, and check whether its content stays the same then. */
async function showNote(
    notes: [path: string, content: string][],
    mode: 'preview' | 'source',
    selector: string,
    awaitedText: string
): Promise<ShownNote> {
    const shown = await browser.executeObsidian(async ({ app }, input) => {
        const { vault, workspace } = app as unknown as TestApp;
        for (const [path, content] of input.notes) {
            const file = vault.getAbstractFileByPath(path);
            await (file ? vault.modify(file, content) : vault.create(path, content));
        }
        const leaf = workspace.getLeaf();
        await leaf.setViewState({
            type: 'markdown',
            state: { file: input.notes[0][0], mode: input.mode, source: false }
        });
        const getTexts = (): string[] => Array
            .from(leaf.view.contentEl.querySelectorAll<HTMLElement>(input.selector))
            .filter(element => element.offsetParent !== null)
            .map(element => element.textContent ?? '');
        const wait = (duration: number): Promise<void> =>
            new Promise(resolve => window.setTimeout(resolve, duration));
        const start = performance.now();
        while (!getTexts().some(text => text.includes(input.awaitedText)) && performance.now() - start < 15000) {
            await wait(50);
        }
        await wait(1500);
        let laterChanges = 0;
        const observer = new MutationObserver(records => {
            laterChanges += records.length;
        });
        observer.observe(leaf.view.contentEl, { childList: true, subtree: true, characterData: true });
        await wait(700);
        observer.disconnect();
        return { texts: getTexts(), laterChanges };
    }, { notes, mode, selector, awaitedText });
    return shown as ShownNote;
}

describe('rendering of long and corrupted notes', () => {
    it('finishes an embedded note with a long definition list', async () => {
        const items = Array.from({ length: 600 }, (_, index) => `Term ${index}\n:   Text ${index}`);
        const { texts, laterChanges } = await showNote([
            ['embedding.md', 'before\n\n![[embedded]]\n\nafter'],
            ['embedded.md', `# Heading\n\nintro\n\n${items.join('\n\n')}\n\noutro`]
        ], 'preview', '.markdown-embed dl.pem-definition-list > *', 'Text 599');

        expect(texts).toEqual(Array.from({ length: 600 }, (_, index) =>
            [`Term ${index}`, `Text ${index}`]).flat());
        expect(laterChanges).toBe(0);
    });

    it('keeps the content around a definition list in a fenced div', async () => {
        const { texts } = await showNote([
            ['list-in-div.md', 'before\n\n::: note\nintro\n\nTerm\n\n:   Text\n\noutro\n\n:::\n\n' +
                '::: tip\nTerm 2\n:   Text 2\n:::\n\nafter']
        ], 'preview', '.pem-fenced-div-content > :not(:empty), .el-p > p:not(:empty)', 'after');

        expect(texts.map(text => text.trim()))
            .toEqual(['before', 'intro', 'TermText', 'outro', 'Term 2Text 2', 'after']);
    });

    for (const [name, marker] of [['quotes', '> '], ['lists', '- ']]) {
        it(`opens a note with thousands of nested ${name}`, async () => {
            const { texts } = await showNote([
                [`nested-${name}.md`, `start\n\n${marker.repeat(3000)}x\n\nend`]
            ], 'source', '.cm-content', 'start');

            expect(texts).toHaveLength(1);
            expect(texts[0]).toContain('start');
        });
    }
});
