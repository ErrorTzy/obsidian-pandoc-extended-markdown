import { $, browser, expect } from '@wdio/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

import {
    ReadingModeCase,
    renderInReadingMode,
    renderWithPandoc
} from '../helpers/pandocTableStructure';

const BATCH_SIZE = 22;
/** Pandoc loses the list in this cell, which only consists of paragraphs for it. */
const LOSSY_CASES = ['ml list'];

const PIPE = '| A | B |\n|---|:-:|\n| 1 | *2* |';
const SIMPLE = 'A    B\n---  ---\n1    2';
const MULTILINE = '-----------\nA    B\n---- ------\n1    two\n     lines\n\n2    x\n-----------';
const GRID = '+---+---+\n| a | b |\n+===+===+\n| 1 | 2 |\n+---+---+';

const indent = (text: string, columns: number): string =>
    text.replace(/^(?=.)/gm, ' '.repeat(columns));
const quote = (text: string): string =>
    text.replace(/^.*$/gm, line => `> ${line}`.trimEnd());

const cell = (text: string): string => {
    const border = `+${'-'.repeat(32)}+`;
    return [border, ...text.split('\n').map(line => `| ${line.padEnd(30)} |`), border].join('\n');
};

const CONTAINERS: Record<string, string> = {
    'several tables': [SIMPLE, MULTILINE, 'text', PIPE, GRID].join('\n\n'),
    'a loose list': `- item\n\n${indent(MULTILINE, 2)}\n\n- next\n  - nested`,
    'an ordered list': `1. item\n\n${indent(GRID, 3)}\n\n2. next`,
    'a task list': `- plain\n\n${indent(PIPE, 2)}\n\n- other`,
    'the start of a list item': `- ${indent(PIPE, 2).trimStart()}\n- next`,
    'a nested list': `- a\n  - b\n\n${indent(SIMPLE, 4)}\n\n  - c`,
    'a quote': quote(`text\n\n${SIMPLE}\n\n: Caption\n\nafter`),
    'a nested quote': quote(quote(MULTILINE)),
    'a fenced div': `::: note\nbefore\n\n${PIPE}\n\nafter\n:::\n\nEnd`,
    'a fenced div without blank lines': `::: note\n${GRID}\n:::\n\nEnd`,
    'nested fenced divs': `:::: note\na\n\n::: note\n\n${SIMPLE}\n\n:::\n\nb\n\n${GRID}\n\n::::\n\nEnd`,
    'a list in a fenced div': `::: note\n\n- item\n\n${indent(SIMPLE, 2)}\n\n:::\n\nEnd`,
    'a definition': `text\n\nterm\n\n:   body\n\n${indent(`${MULTILINE}\n\n: Caption`, 4)}\n\nEnd`,
    'the start of a definition': `text\n\nterm\n:   ${indent(GRID, 4).trimStart()}\n\nterm\n:   x\n\nEnd`,
    'a fenced div in a grid cell': cell('a\n\n::: note\nb\n\n- c\n\n  ::: tip\n  d\n  :::\n\n:::'),
    'an open fenced div in a grid cell': `${cell('::: note\na')}\n\nEnd`,
    'definitions in a grid cell': cell('a\n\nT *b*\n\n:   c\n\n    - d\n\nU\n:   e\n:   (@) f'),
    'numbered items with a # in a grid cell': cell('1. a\n#. b\n#. c\n\nd\n\n#. e\n2. f'),
    'a footnote': `text[^a].\n\n[^a]: First\n\n${indent(SIMPLE, 4)}\n\nEnd`
};

const EDITS: Record<string, string[]> = {
    'a cell': [`a\n\n${SIMPLE}\n\nb`, `a\n\n${SIMPLE.replace('2', '9')}\n\nb`],
    'column borders, which look the same to Obsidian': [
        `a\n\n${MULTILINE}`,
        `a\n\n${MULTILINE.replace('---- ------', '----- -----')}`
    ],
    'a caption which is removed and added': [
        `${SIMPLE}\n\n: One\n\na`, `${SIMPLE}\n\na`, `${SIMPLE}\n\n: Two\n\na`
    ],
    'text which turns into a table and back': [
        'A    B\n1    2\n\na', `${SIMPLE}\n\na`, 'A    B\n1    2\n\na'
    ],
    'text before a table': [`a\n\n${GRID}`, `a\n\nb\n\nc\n\n${GRID}`],
    'a table in a fenced div': [
        `::: note\n\nin\n\n${SIMPLE}\n\n:::\n\na`,
        `::: note\n\nin\n\n${SIMPLE.replace('2', '9')}\n\n:::\n\na`
    ],
    'a list around a table': [
        `- item\n\n${indent(SIMPLE, 2)}\n\na`, `- edited\n\n${indent(SIMPLE, 2)}\n\na`
    ],
    'the order of tables': [`${SIMPLE}\n\n${PIPE}\n\na`, `${GRID}\n\n${SIMPLE}`],
    'a definition': [
        `term\n\n:   text\n\n${indent(PIPE, 4)}\n\na`,
        `term\n\n:   text\n\n${indent(PIPE.replace('1', '5'), 4)}\n\na`
    ]
};

function readFixtures(): ReadingModeCase[] {
    const text = readFileSync(join(process.cwd(), 'tests/fixtures/pandocTables.txt'), 'utf8');
    return Array.from(text.matchAll(/^%%% (.+)\n([\s\S]*?)\n%%%\n/gm))
        .map(([, name, markdown]) => ({ name, steps: [markdown] }))
        .filter(({ name }) => !LOSSY_CASES.includes(name));
}

function createCases(documents: Record<string, string | string[]>): ReadingModeCase[] {
    return Object.entries(documents).map(([name, steps]) => ({ name, steps: [steps].flat() }));
}

function createBatches(): Array<[name: string, cases: ReadingModeCase[]]> {
    const fixtures = readFixtures();
    const count = Math.ceil(fixtures.length / BATCH_SIZE);
    return Array.from({ length: count }, (_, index): [string, ReadingModeCase[]] => [
        `in recorded documents (${index + 1} of ${count})`,
        fixtures.slice(index * BATCH_SIZE, (index + 1) * BATCH_SIZE)
    ]);
}

async function expectPandocStructure(cases: ReadingModeCase[]): Promise<void> {
    const rendered = await renderInReadingMode(cases);
    const expected = await renderWithPandoc(cases.flatMap(({ steps }) => steps));
    const actual = rendered.flatMap(({ steps }) => steps);
    const names = cases.flatMap(({ name, steps }) => steps.map((_, index) => `${name}, version ${index + 1}`));

    expect(names.map((name, index) => ({ name, tables: actual[index] })))
        .toEqual(names.map((name, index) => ({ name, tables: expected[index] })));
    expect(rendered.map(({ rerendered }) => rerendered))
        .toEqual(rendered.map(({ steps }) => steps[steps.length - 1]));
    expect(rendered.flatMap(({ errors }) => errors)).toEqual([]);
}

describe('Pandoc tables in Reading mode', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
    });

    createBatches().forEach(([name, cases]) => {
        it(`match the DOM of the installed Pandoc ${name}`, () => expectPandocStructure(cases));
    });

    it('match the DOM of the installed Pandoc in other blocks', () =>
        expectPandocStructure(createCases(CONTAINERS)));

    it('match the DOM of the installed Pandoc after edits', () =>
        expectPandocStructure(createCases(EDITS)));

    it('follow the settings of each extension', async () => {
        const rendered = await renderInReadingMode([
            { name: 'simple', steps: [SIMPLE], settings: { enableSimpleTables: false } },
            { name: 'multiline', steps: [MULTILINE], settings: { enableMultilineTables: false, enableSimpleTables: false } },
            { name: 'grid', steps: [GRID], settings: { enableGridTables: false } },
            { name: 'captions', steps: [`${SIMPLE}\n\n: Caption`], settings: { enableTableCaptions: false } },
            { name: 'attributes', steps: [`${SIMPLE}\n\n: Caption {#id}`], settings: { enableTableAttributes: false } }
        ]);
        const [simple, multiline, grid, [captions], [attributes]] = rendered.map(({ steps }) => steps[0]);

        expect([simple, multiline, grid]).toEqual([[], [], []]);
        expect(captions).not.toContain('<caption>');
        expect(attributes).toContain('Caption {#id}');
    });

    it('appear in definitions with other syntax, printed notes, and page previews', async () => {
        const table = `${SIMPLE}\n\n: Caption`;
        const target = `# One\n\n${PIPE}\n\n# Two\n\n${table}`;
        const host = `[[tables-target#Two]]\n\nterm\n\n:   x^2^\n\n${indent(SIMPLE, 4)}`;
        const result = await browser.executeObsidian(async (
            { app: typedApp, obsidian: { MarkdownRenderer } },
            targetText: string,
            hostText: string
        ) => {
            const app = typedApp as any;
            const pause = (duration: number) => new Promise(resolve => setTimeout(resolve, duration));
            await app.vault.create('tables-target.md', targetText);
            const file = await app.vault.create('tables-preview.md', hostText);
            // The link can only show a heading which the metadata cache knows.
            await pause(1000);
            const leaf = app.workspace.getLeaf();
            await leaf.openFile(file);
            await leaf.setViewState({ type: 'markdown', state: { file: file.path, mode: 'preview' } });
            await pause(700);
            const definition = leaf.view.previewMode.renderer.sizerEl.querySelector('dd') as HTMLElement;

            const print = document.body.createDiv({ cls: 'print' });
            const printed = print.createDiv({ cls: 'markdown-preview-view markdown-rendered' });
            const plugin = app.plugins.plugins['pandoc-extended-markdown'];
            await MarkdownRenderer.render(app, targetText, printed, 'tables-target.md', plugin);
            await pause(300);
            const captions = Array.from(printed.querySelectorAll('table.pem-table'))
                .map(element => element.querySelector('caption')?.textContent ?? null);
            print.remove();
            return {
                definition: Array.from(definition.children).map(({ tagName }) => tagName),
                superscript: definition.querySelector('p > sup')?.textContent,
                printed: captions
            };
        }, target, host);
        expect(result).toEqual({
            definition: ['P', 'TABLE'],
            superscript: '2',
            printed: [null, 'Caption']
        });

        await $('.markdown-preview-view a.internal-link').moveTo();
        const popover = $('.hover-popover table.pem-table');
        await popover.waitForExist({ timeout: 5000 });
        const preview = await browser.execute(() =>
            Array.from(document.querySelectorAll('.hover-popover :is(h1[data-heading], caption)'))
                .map(element => element.textContent));
        expect(preview).toEqual(['Two', 'Caption']);
    });

    it('keep task checkboxes, footnote links, and embeds working', async () => {
        const text = [
            'text[^a]', '', '- [ ] first', '', indent(SIMPLE, 2), '', '- [ ] second', '',
            '| A[^a] | B |', '|---|---|', '| $x$ | [[missing]] |', '', '[^a]: Note'
        ].join('\n');
        const result = await browser.executeAsync(async (source: string, done: (value: unknown) => void) => {
            const { app } = window as any;
            const pause = (duration: number) => new Promise(resolve => setTimeout(resolve, duration));
            const show = async (path: string, content: string) => {
                const file = await app.vault.create(path, content);
                const leaf = app.workspace.getLeaf();
                await leaf.openFile(file);
                await leaf.setViewState({ type: 'markdown', state: { file: path, mode: 'preview' } });
                await pause(700);
                return { file, root: leaf.view.previewMode.renderer.sizerEl as HTMLElement };
            };
            const { file, root } = await show('tables-host.md', source);
            const references = Array.from(root.querySelectorAll('sup.footnote-ref'));
            const summary = {
                references: references.map(({ id }) => id).filter((id, index, ids) => id && ids.indexOf(id) === index).length,
                notesExist: references.every(reference =>
                    root.querySelector(`[id="${reference.querySelector('a')?.getAttribute('href')?.slice(1)}"]`)),
                math: root.querySelectorAll('table mjx-container').length,
                unresolved: root.querySelectorAll('table a.internal-link.is-unresolved').length
            };
            const boxes = root.querySelectorAll<HTMLInputElement>('.task-list-item-checkbox');
            boxes[1].click();
            await pause(400);
            const toggled = (await app.vault.read(file)).match(/\[.\] \w+/g);
            const embed = await show('tables-embed.md', 'before\n\n![[tables-host]]');
            done({
                ...summary,
                toggled,
                embedded: embed.root.querySelectorAll('.internal-embed table.pem-table').length
            });
        }, text);

        expect(result).toEqual({
            references: 2,
            notesExist: true,
            math: 1,
            unresolved: 1,
            toggled: ['[ ] first', '[x] second'],
            embedded: 2
        });
    });

    it('scroll on their own if they are wide', async () => {
        const cells = (text: string): string => `| ${Array(30).fill(text).join(' | ')} |`;
        const table = `${cells('a_long_header')}\n${cells('---')}\n${cells('a_long_cell')}`;
        const text = [
            '::: note', 'text', '', table, ':::', '',
            'Term', '', `:   text`, '', indent(table, 4), '', 'End'
        ].join('\n');
        const result = await browser.executeAsync(async (source: string, done: (value: unknown) => void) => {
            const { app } = window as any;
            const file = await app.vault.create('tables-wide.md', source);
            const leaf = app.workspace.getLeaf();
            await leaf.openFile(file, { state: { mode: 'preview' } });
            await new Promise(resolve => setTimeout(resolve, 700));
            const { previewEl } = leaf.view.previewMode.renderer;
            const scrolls = (element: Element) => element.scrollWidth > element.clientWidth;
            done({
                note: scrolls(previewEl),
                tables: Array.from(previewEl.querySelectorAll('.pem-fenced-div-content, dl'), scrolls as any)
            });
        }, text);

        expect(result).toEqual({ note: false, tables: [true, true] });
    });
});
