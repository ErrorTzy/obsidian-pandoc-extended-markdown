import { browser, expect } from '@wdio/globals';

import { ensureActiveFileReadingMode } from '../helpers/readingMode';

const filePath = 'pandoc-list-spacing-suffix-reading-mode.md';
const parentText = 'PARENT_BECOMES_TEXT';

describe('Blocks after a blank line in a list which is text for Pandoc', () => {
    before(async () => {
        await browser.reloadObsidian({
            vault: './tests/e2e/vaults/test-vault'
        });
        await setListSpacing(false);
    });

    after(async () => {
        await setListSpacing(true);
        await deleteFileIfExists(filePath);
    });

    it('promotes every blank-separated list block without consuming a later sibling', async () => {
        const secondChild = 'CHILD_TWO_MUST_STAY';
        await createOrReplaceFile(filePath, [
            'Paragraph',
            `- ${parentText}`,
            '',
            '  - CHILD_ONE_MUST_STAY',
            `  1. ${secondChild}`
        ].join('\n'));
        await openFileInActiveLeaf(filePath);
        await ensureActiveFileReadingMode();

        await browser.waitUntil(async () => {
            const state = await getSemanticBlockState();
            return state.blocks.map(block => block.tag).join(',') === 'P,UL,OL' &&
                state.occurrences.CHILD_ONE_MUST_STAY === 1 &&
                state.occurrences.CHILD_TWO_MUST_STAY === 1;
        }, {
            timeout: 5000,
            timeoutMsg: 'Expected every source-owned list block to survive promotion'
        });

        expect(await getSemanticBlockState()).toEqual({
            blocks: [
                { tag: 'P', text: `Paragraph - ${parentText}` },
                { tag: 'UL', text: 'CHILD_ONE_MUST_STAY' },
                { start: 1, tag: 'OL', text: secondChild }
            ],
            occurrences: {
                CHILD_ONE_MUST_STAY: 1,
                CHILD_TWO_MUST_STAY: 1
            }
        });
    });

    it('promotes a blank-separated block quote without consuming it', async () => {
        const quoteText = 'QUOTE_MUST_STAY';
        await createOrReplaceFile(filePath, [
            'Paragraph',
            `- ${parentText}`,
            '',
            `  > ${quoteText}`
        ].join('\n'));
        await openFileInActiveLeaf(filePath);
        await ensureActiveFileReadingMode();

        await browser.waitUntil(async () => {
            const state = await getSemanticBlockState();
            return state.blocks.some(block => block.tag === 'BLOCKQUOTE' &&
                block.text === quoteText);
        }, {
            timeout: 5000,
            timeoutMsg: 'Expected the source-owned block quote to survive reconciliation'
        });

        expect(await getSemanticBlockState()).toEqual({
            blocks: [
                { tag: 'P', text: `Paragraph - ${parentText}` },
                { tag: 'BLOCKQUOTE', text: quoteText }
            ],
            occurrences: {
                CHILD_ONE_MUST_STAY: 0,
                CHILD_TWO_MUST_STAY: 0
            }
        });
    });

    it('joins a compatible ordered suffix and following sibling into one Pandoc group', async () => {
        await createOrReplaceFile(filePath, [
            'Paragraph',
            `1. ${parentText}`,
            '',
            '   1. CHILD_ONE_MUST_STAY',
            '7. CHILD_TWO_MUST_STAY'
        ].join('\n'));
        await openFileInActiveLeaf(filePath);
        await ensureActiveFileReadingMode();

        await browser.waitUntil(async () => {
            const state = await getSemanticBlockState();
            return state.blocks.map(block => block.tag).join(',') === 'P,OL' &&
                state.occurrences.CHILD_ONE_MUST_STAY === 1 &&
                state.occurrences.CHILD_TWO_MUST_STAY === 1;
        }, {
            timeout: 5000,
            timeoutMsg: 'Expected compatible ordered markers to share one list'
        });

        expect(await getSemanticBlockState()).toEqual({
            blocks: [
                { tag: 'P', text: `Paragraph 1. ${parentText}` },
                {
                    start: 1,
                    tag: 'OL',
                    text: 'CHILD_ONE_MUST_STAY CHILD_TWO_MUST_STAY'
                }
            ],
            occurrences: {
                CHILD_ONE_MUST_STAY: 1,
                CHILD_TWO_MUST_STAY: 1
            }
        });
    });
});

async function getSemanticBlockState(): Promise<{
    blocks: Array<{ tag: string; text: string; start?: number }>;
    occurrences: Record<string, number>;
}> {
    return browser.execute(() => {
        // @ts-ignore
        const activeFile = app.workspace.getActiveFile?.();
        // @ts-ignore
        const leaves = app.workspace.getLeavesOfType?.('markdown') ?? [];
        const leaf = leaves.find((candidate: {
            view?: { file?: { path?: string }, containerEl?: HTMLElement }
        }) => candidate.view?.file?.path === activeFile?.path);
        const section = leaf?.view?.containerEl?.querySelector('.markdown-preview-section') ??
            document.querySelector('.workspace-leaf.mod-active .markdown-preview-section');
        const semanticBlocks = Array.from(section?.children ?? []).flatMap(child => {
            if (!(child instanceof HTMLElement)) {
                return [];
            }
            return Array.from(child.querySelectorAll<HTMLElement>(
                ':scope > :is(p, ul, ol, blockquote)'
            ));
        });
        const text = section?.textContent ?? '';
        const count = (target: string): number => text.split(target).length - 1;
        return {
            blocks: semanticBlocks.map(block => ({
                ...(block.tagName === 'OL'
                    ? { start: (block as HTMLOListElement).start }
                    : {}),
                tag: block.tagName,
                text: (block.textContent ?? '').replace(/\s+/g, ' ').trim()
            })),
            occurrences: {
                CHILD_ONE_MUST_STAY: count('CHILD_ONE_MUST_STAY'),
                CHILD_TWO_MUST_STAY: count('CHILD_TWO_MUST_STAY')
            }
        };
    });
}

async function setListSpacing(enabled: boolean): Promise<void> {
    await browser.execute(async (value: boolean) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        if (plugin?.settings) {
            plugin.settings.enableListsWithoutPrecedingBlankline = value;
            await plugin.saveSettings();
            // @ts-ignore
            app.workspace.updateOptions();
        }
    }, enabled);
    await browser.pause(300);
}

async function createOrReplaceFile(path: string, content: string): Promise<void> {
    await browser.execute(async (filePath: string, data: string) => {
        // @ts-ignore
        const existing = app.vault.getAbstractFileByPath(filePath);
        if (existing) {
            // @ts-ignore
            await app.vault.modify(existing, data);
            return;
        }
        // @ts-ignore
        await app.vault.create(filePath, data);
    }, path, content);
}

async function openFileInActiveLeaf(path: string): Promise<void> {
    await browser.execute(async (filePath: string) => {
        // @ts-ignore
        const file = app.vault.getAbstractFileByPath(filePath);
        if (!file) {
            return;
        }
        // @ts-ignore
        const leaves = app.workspace.getLeavesOfType('markdown');
        // @ts-ignore
        const leaf = leaves[0] ?? app.workspace.getLeaf();
        await leaf.setViewState({
            type: 'markdown',
            state: { file: filePath, mode: 'source', source: false }
        });
        // @ts-ignore
        app.workspace.setActiveLeaf(leaf, { focus: true });
    }, path);
    await browser.waitUntil(async () => browser.execute((filePath: string) => {
        // @ts-ignore
        return app.workspace.getActiveFile()?.path === filePath;
    }, path), { timeout: 5000 });
}

async function deleteFileIfExists(path: string): Promise<void> {
    await browser.execute(async (filePath: string) => {
        // @ts-ignore
        const file = app.vault.getAbstractFileByPath(filePath);
        if (file) {
            // @ts-ignore
            await app.vault.delete(file);
        }
    }, path);
}
