import { browser, expect } from '@wdio/globals';

const PLUGIN_ID = 'pandoc-extended-markdown';
const NOTE = 'pandoc-tables-test.md';

const SIMPLE = [
    '  Right     Left     Center     Default',
    '-------     ------ ----------   -------',
    '     12     12        12            12',
    '    123     123       123          123',
    '',
    'Table: A *simple* table. {#tbl:simple .fancy}'
];
const MULTILINE = [
    '-------------------------------',
    'Name         Description',
    '------------ ------------------',
    'First        Spans multiple',
    '             lines.',
    '',
    'Second       - literal marker',
    '-------------------------------'
];
const GRID = [
    '+-------------+-------+----------+',
    '| Property            | Earth    |',
    '+=============+=======+=========:+',
    '| Temperature | min   | -89.2    |',
    '|             +-------+----------+',
    '|             | max   | 56.7     |',
    '+-------------+-------+----------+',
    '| - one       | x^2^  | **b**    |',
    '| - two       |       |          |',
    '+-------------+-------+----------+'
];
const PIPE = [
    '| A   | B   |',
    '|-----|:---:|',
    '| one | two |',
    '',
    ': A pipe table with a [link][ref] and a note.[^note]',
    '',
    '[ref]: https://example.com',
    '',
    '[^note]: The note.'
];
const NATIVE = ['| C   | D   |', '|-----|-----|', '| 1   | 2   |'];

interface EditorState {
    cursorLine: string;
    cursorColumn: number;
    /** Text of the cell which is being edited in place, if it has the focus. */
    cell: string | null;
    focusedInCell: boolean;
    renderedTables: number;
    nativeTables: number;
    sourceLines: string[];
    text: string;
}

async function openDocument(lines: string[], cursorLine: number): Promise<void> {
    const error = await browser.executeAsync(async (
        path: string,
        text: string,
        cursor: number,
        done: (result: string | null) => void
    ) => {
        try {
            const app = (window as any).app;
            const existing = app.vault.getAbstractFileByPath(path);
            const file = existing ?? await app.vault.create(path, '');
            const leaf = app.workspace.getLeaf();
            await leaf.openFile(file);
            const viewState = leaf.getViewState();
            viewState.state.mode = 'source';
            viewState.state.source = false;
            await leaf.setViewState(viewState);
            const { cm } = leaf.view.editor.editorComponent;
            cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert: text } });
            cm.dispatch({ selection: { anchor: cm.state.doc.line(cursor + 1).from } });
            cm.focus();
            setTimeout(() => done(null), 500);
        } catch (failure) {
            done(String(failure));
        }
    }, NOTE, lines.join('\n'), cursorLine);
    expect(error).toBe(null);
}

async function setCursor(line: number, column = 0): Promise<void> {
    await browser.execute((lineIndex: number, offset: number) => {
        const { cm } = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
        cm.dispatch({ selection: { anchor: cm.state.doc.line(lineIndex + 1).from + offset } });
        cm.focus();
    }, line, column);
    await browser.pause(150);
}

async function getState(): Promise<EditorState> {
    return browser.execute(() => {
        const { editor } = (window as any).app.workspace.getLeaf().view;
        const { cm, tableCell } = editor.editorComponent;
        const content = cm.contentDOM as HTMLElement;
        const { head } = cm.state.selection.main;
        const line = cm.state.doc.lineAt(head);
        return {
            cursorLine: line.text,
            cursorColumn: head - line.from,
            cell: document.activeElement?.closest('.pem-table-widget .table-cell-wrapper')
                ? tableCell.cm.state.doc.toString()
                : null,
            focusedInCell: !!document.activeElement?.closest('.cm-table-widget'),
            renderedTables: content.querySelectorAll('.pem-table-widget').length,
            nativeTables: content.querySelectorAll('.cm-table-widget').length,
            sourceLines: Array.from(content.querySelectorAll('.cm-pem-table-source'))
                .map(line => (line.textContent ?? '').replace(/\u200b/g, '')),
            text: cm.state.doc.toString()
        };
    }) as Promise<EditorState>;
}

/** Rows of a rendered table: the caption, then the markup of every cell. */
async function getRenderedRows(index = 0): Promise<string[]> {
    return browser.execute((tableIndex: number) => {
        const widget = document.querySelectorAll('.workspace-leaf.mod-active .pem-table-widget')[tableIndex];
        return Array.from(widget?.querySelectorAll('caption, tr') ?? []).map(row => {
            const cells = row.tagName === 'CAPTION' ? [row] : Array.from(row.children);
            return cells.map(cell => cell.innerHTML.replace(/ dir="auto"|\n/g, '').trim()).join(' | ');
        });
    }, index) as Promise<string[]>;
}

async function clickCell(text: string, tagName = 'td'): Promise<void> {
    const cell = await browser.$(
        `//div[contains(@class,"pem-table-widget")]//${tagName}[normalize-space()="${text}"]`
    );
    await cell.click();
    await browser.pause(200);
}

/** Press keys or chords one after another. */
async function press(...keys: Array<string | string[]>): Promise<void> {
    for (const key of keys) {
        await browser.keys(key);
    }
    await browser.pause(200);
}

async function showSource(): Promise<void> {
    await browser.execute(() => document
        .querySelector<HTMLElement>('.pem-table-widget .edit-block-button')?.click());
    await browser.pause(200);
}

/** Text of the document between its first and last line and their blank neighbours. */
async function getParsedSource(): Promise<string[]> {
    return (await getState()).text.split('\n').slice(2, -2);
}

function surround(table: string[]): string[] {
    return ['Text', '', ...table, '', 'End'];
}

describe('Pandoc tables in Live Preview', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
        await browser.executeAsync(async (pluginId: string, done: () => void) => {
            await (window as any).app.plugins.enablePlugin(pluginId);
            setTimeout(done, 300);
        }, PLUGIN_ID);
    });

    describe('rendering', () => {
        it('renders a simple table with its caption and attributes', async () => {
            await openDocument(['Text', '', ...SIMPLE, '', 'End'], 0);

            expect(await getRenderedRows()).toEqual([
                'A <em>simple</em> table.',
                'Right | Left | Center | Default',
                '12 | 12 | 12 | 12',
                '123 | 123 | 123 | 123'
            ]);
            const table = await browser.execute(() => {
                const element = document.querySelector<HTMLElement>('.pem-table-widget > table');
                return {
                    id: element?.id,
                    className: element?.className,
                    alignments: Array.from(element?.querySelectorAll('th') ?? [])
                        .map(cell => cell.style.textAlign)
                };
            });
            expect(table).toEqual({
                id: 'tbl:simple',
                className: 'fancy',
                alignments: ['right', 'left', 'center', '']
            });
        });

        it('renders a multiline table and keeps list markers in its cells literal', async () => {
            await openDocument(['Text', '', ...MULTILINE, '', 'End'], 0);

            expect(await getRenderedRows()).toEqual([
                'Name | Description',
                'First | Spans multiple lines.',
                'Second | - literal marker'
            ]);
        });

        it('renders grid table spans and block content', async () => {
            await openDocument(['Text', '', ...GRID, '', 'End'], 0);

            expect(await getRenderedRows()).toEqual([
                'Property | Earth',
                'Temperature | min | -89.2',
                'max | 56.7',
                '<ul><li>one</li><li>two</li></ul> | x<sup class="pem-superscript">2</sup> | <strong>b</strong>'
            ]);
            const spans = await browser.execute(() =>
                Array.from(document.querySelectorAll<HTMLTableCellElement>('.pem-table-widget [colspan], .pem-table-widget [rowspan]'))
                    .map(cell => [cell.textContent, cell.colSpan, cell.rowSpan]));
            expect(spans).toEqual([['Property', 2, 1], ['Temperature', 1, 2]]);
        });

        it('renders fenced divs and definition lists in grid cells', async () => {
            await openDocument(['Text', '',
                '+----------------+----------+',
                '| ::: note       | Term     |',
                '| a              |          |',
                '|                | :   *b*  |',
                '| :::            |          |',
                '+----------------+----------+',
                '', 'End'], 0);

            const blocks = await browser.execute(() => {
                const [div, list] = ['.pem-fenced-div', '.pem-definition-list'].map(selector =>
                    document.querySelector<HTMLElement>(`.pem-table-widget td > ${selector}`));
                const definition = list?.querySelector('dd');
                return {
                    title: div?.querySelector('.pem-fenced-div-title')?.textContent,
                    content: div?.querySelector('.pem-fenced-div-content')?.innerHTML,
                    term: list?.querySelector('dt')?.textContent,
                    definition: definition?.innerHTML,
                    hasMarker: definition && getComputedStyle(definition).display === 'list-item'
                };
            });
            expect(blocks).toEqual({
                title: 'Note',
                content: '<p>a</p>',
                term: 'Term',
                definition: '<p><em>b</em></p>',
                hasMarker: true
            });
        });

        it('resolves references from the rest of the document', async () => {
            await openDocument(['Text[^note]', '', ...PIPE, '', 'End'], 0);

            const caption = await browser.execute(() => {
                const element = document.querySelector('.pem-table-widget caption');
                return {
                    href: element?.querySelector('a')?.getAttribute('href'),
                    note: element?.querySelector('sup')?.textContent
                };
            });
            expect(caption).toEqual({ href: 'https://example.com', note: '2' });
        });

        it('leaves plain pipe tables to the native table editor', async () => {
            await openDocument(['Text', '', ...NATIVE, '', ...PIPE, '', 'End'], 0);

            expect(await getState()).toMatchObject({ renderedTables: 1, nativeTables: 1 });
        });

        it('does not render tables in source mode', async () => {
            await openDocument(['Text', '', ...GRID, '', 'End'], 0);
            await browser.executeAsync((done: () => void) => {
                const leaf = (window as any).app.workspace.getLeaf();
                const viewState = leaf.getViewState();
                viewState.state.source = true;
                leaf.setViewState(viewState).then(() => setTimeout(done, 300));
            });

            expect(await getState()).toMatchObject({ renderedTables: 0, sourceLines: [] });
        });

        it('follows a changed setting without reopening the note', async () => {
            await openDocument(['Text', '', ...GRID, '', 'End'], 0);
            const setGridTables = async (enabled: boolean): Promise<void> => {
                await browser.executeAsync((pluginId: string, value: boolean, done: () => void) => {
                    const { app } = window as any;
                    app.plugins.plugins[pluginId].settings.enableGridTables = value;
                    app.workspace.updateOptions();
                    setTimeout(done, 300);
                }, PLUGIN_ID, enabled);
            };

            await setGridTables(false);
            expect((await getState()).renderedTables).toBe(0);
            await setGridTables(true);
            expect((await getState()).renderedTables).toBe(1);
        });
    });

    describe('editing a cell', () => {
        it('edits a grid table cell while the rest stays rendered', async () => {
            await openDocument(surround(GRID), 0);
            const rows = await getRenderedRows();
            await clickCell('56.7');
            await press('End', '1', '2', '3', '4', '5');

            expect(await getState()).toMatchObject({
                cell: '56.712345',
                renderedTables: 1,
                sourceLines: [],
                cursorLine: '|             | max   | 56.712345 |'
            });
            expect(await getParsedSource()).toEqual([
                '+-------------+-------+-----------+',
                '| Property            | Earth     |',
                '+=============+=======+==========:+',
                '| Temperature | min   | -89.2     |',
                '|             +-------+-----------+',
                '|             | max   | 56.712345 |',
                '+-------------+-------+-----------+',
                '| - one       | x^2^  | **b**     |',
                '| - two       |       |           |',
                '+-------------+-------+-----------+'
            ]);

            await setCursor(0);
            expect(await getRenderedRows()).toEqual(
                rows.map(row => row.replace('56.7', '56.712345'))
            );
        });

        it('returns to the previous layout when text is deleted or undone', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('56.7');
            await press('End', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x');
            await press('Backspace', 'Backspace', 'Backspace', 'Backspace',
                'Backspace', 'Backspace', 'Backspace', 'Backspace');
            expect(await getParsedSource()).toEqual(GRID);

            await browser.pause(600);
            await press('y', 'y', 'y', 'y', 'y', 'y', 'y', 'y');
            expect(await getParsedSource()).not.toEqual(GRID);
            await press(['Control', 'z']);
            expect(await getParsedSource()).toEqual(GRID);
            expect((await getState()).cell).toBe('56.7');
        });

        it('edits simple and multiline tables and captions', async () => {
            await openDocument(surround(SIMPLE), 0);
            await clickCell('A simple table.', 'caption');
            await press('End', '!');
            expect(await getState()).toMatchObject({
                cell: 'A *simple* table.!',
                cursorLine: 'Table: A *simple* table.! {#tbl:simple .fancy}'
            });

            await openDocument(surround(MULTILINE), 0);
            await clickCell('Spans multiple lines.');
            // The End key would stop at the end of a wrapped line.
            await press(['Control', 'a'], 'ArrowRight', ' ', 'n', 'o', 'w');
            expect((await getState()).cell).toBe('Spans multiple lines. now');
            expect(await getParsedSource()).toEqual(MULTILINE.map(line =>
                line.replace('             lines.', '             lines. now')));
        });

        it('escapes separators of a pipe table', async () => {
            await openDocument(surround(PIPE.slice(0, 5)), 0);
            await clickCell('two');
            await press('End', '|', ['Shift', 'Enter'], 'x');

            expect(await getState()).toMatchObject({
                cell: 'two|\nx',
                cursorLine: '| one | two\\|<br>x |'
            });
        });

        it('continues a list in a grid table cell', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('one two');
            await press(['Control', 'a'], 'ArrowRight', 'Enter', 'x');

            expect((await getState()).cell).toBe('- one\n- two\n- x');
            expect((await getParsedSource())[9]).toBe('| - x         |       |          |');
        });

        it('keeps the markup around a table in a quoted list', async () => {
            const lines = ['> - x', '>', '>   | A | B |', '>   |---|---|', '>   | 1 | 2 |', '', 'End'];
            await openDocument(lines, 6);
            await clickCell('1');
            await press('End', '0', '0', 'Tab', 'Tab', 'n');

            expect((await getState()).text.split('\n').slice(2, 6)).toEqual([
                '>   | A | B |',
                '>   |---|---|',
                '>   | 100 | 2 |',
                '>   | n |   |'
            ]);
        });

        it('applies formatting commands to the cell', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('min');
            await press(['Control', 'a'], ['Control', 'b']);

            expect((await getState()).cell).toBe('**min**');
            expect((await getParsedSource()).slice(3, 5)).toEqual([
                '| Temperature | **min** | -89.2    |',
                '|             +---------+----------+'
            ]);
        });

        it('moves between cells like the native table editor', async () => {
            await openDocument(surround(SIMPLE), 1);
            const visited: Array<string | null> = [];
            const visit = async (...keys: Array<string | string[]>): Promise<void> => {
                await press(...keys);
                visited.push((await getState()).cell);
            };
            await visit('ArrowDown');
            await visit('ArrowDown');
            await visit('Tab');
            await visit('Enter');
            await visit(['Shift', 'Tab']);
            await visit('ArrowRight', 'ArrowRight');
            expect(visited).toEqual(['A *simple* table.', 'Right', 'Left', '12', '12', '12']);
            expect((await getState()).cursorColumn).toBe(12);

            await press('ArrowDown', 'ArrowDown');
            expect(await getState()).toMatchObject({ cell: null, cursorLine: '', renderedTables: 1 });
            await press('ArrowUp');
            expect((await getState()).cell).toBe('123');
        });

        it('adds a row after the last cell and can undo it', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('b');
            await press('Tab');
            const added = ['|             |       |          |', GRID[GRID.length - 1]];
            expect(await getParsedSource()).toEqual([...GRID, ...added]);
            expect((await getState()).cell).toBe('');

            await press(['Control', 'z']);
            expect(await getParsedSource()).toEqual(GRID);
            expect((await getState()).cell).toBe('**b**');
        });

        it('offers table actions in the menu of a cell', async () => {
            await openDocument(surround(GRID), 0);
            await browser.execute(() => {
                const { workspace } = (window as any).app;
                const reference = workspace.on('editor-menu', (menu: any) => {
                    (window as any).tableMenu = menu;
                    workspace.offref(reference);
                });
            });
            const cell = await browser.$('//td[normalize-space()="56.7"]');
            await cell.click({ button: 'right' });
            await browser.pause(300);
            const titles = await browser.execute(() => {
                const menu = (window as any).tableMenu;
                const items = menu.items.map((item: any) => item.titleEl?.textContent);
                menu.items[items.indexOf('Add row below')].callback();
                menu.hide();
                return items as string[];
            });
            await browser.pause(200);

            expect(titles).toContain('Edit table source');
            expect((await getParsedSource()).slice(5, 9)).toEqual([
                GRID[5], GRID[6], '|             |       |          |', GRID[6]
            ]);
        });

        it('follows changes from outside the cell', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('max');
            await browser.execute(() => {
                const { cm } = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
                const offset = cm.state.doc.toString().indexOf('max');
                cm.dispatch({
                    changes: [{ from: 0, insert: 'More\n\n' }, { from: offset, to: offset + 3, insert: 'top' }]
                });
            });
            await browser.pause(200);
            expect((await getState()).cell).toBe('top');

            await press('End', '!');
            expect(await getState()).toMatchObject({
                cell: 'top!',
                cursorLine: '|             | top!  | 56.7     |'
            });
        });

        it('opens the cell of a search match', async () => {
            await openDocument(surround(GRID), 0);
            await press(['Control', 'f'], '5', '6', '.', '7', 'Enter', 'Escape');

            expect(await getState()).toMatchObject({ cell: '56.7', renderedTables: 1 });
            await press('9');
            expect((await getState()).cell).toBe('9');
        });

        it('continues in the source when Live Preview is turned off', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('min');
            await press('End');
            await browser.execute(() => (window as any).app.commands
                .executeCommandById('editor:toggle-source'));
            await browser.pause(300);
            await press('Q');
            const state = await getState();
            await browser.execute(() => (window as any).app.commands
                .executeCommandById('editor:toggle-source'));
            await browser.pause(300);

            expect(state).toMatchObject({
                cell: null,
                renderedTables: 0,
                cursorLine: '| Temperature | minQ   | -89.2    |'
            });
        });

        it('shows the source if the native cell editor is unavailable', async () => {
            await openDocument(surround(GRID), 0);
            const toggleHost = (isAvailable: boolean): Promise<void> => browser.execute(available => {
                const host = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
                if (available) {
                    delete host.editTableCell;
                } else {
                    host.editTableCell = null;
                }
            }, isAvailable);
            await toggleHost(false);
            await clickCell('56.7');
            const state = await getState();
            await toggleHost(true);

            expect(state).toMatchObject({
                sourceLines: GRID,
                cursorLine: '|             | max   | 56.7     |',
                cursorColumn: 24
            });
        });
    });

    describe('editing the source', () => {
        const sources: Array<[string, string[]]> = [
            ['simple', SIMPLE],
            ['multiline', MULTILINE],
            ['grid', GRID]
        ];
        sources.forEach(([name, table]) => {
            it(`shows the unmodified source of a ${name} table on request`, async () => {
                await openDocument(surround(table), 0);
                await showSource();
                expect(await getState()).toMatchObject({
                    cell: null, renderedTables: 0, sourceLines: table
                });

                await setCursor(0);
                expect(await getState()).toMatchObject({ renderedTables: 1, sourceLines: [] });
            });
        });

        it('shows the source of the edited cell through a command', async () => {
            await openDocument(surround(GRID), 0);
            await clickCell('56.7');
            await browser.execute(() => (window as any).app.commands
                .executeCommandById('pandoc-extended-markdown:edit-table-source'));
            await browser.pause(200);

            expect(await getState()).toMatchObject({
                sourceLines: GRID,
                cursorLine: '|             | max   | 56.7     |'
            });
        });

        it('keeps a table which is being written as source', async () => {
            await openDocument(['Text', '', ''], 2);
            await press(...'A   B'.split(''), 'Enter', ...'--- ---'.split(''), 'Enter',
                ...'1   2'.split(''));
            expect((await getState()).sourceLines).toEqual(['A   B', '--- ---', '1   2']);

            await press('Enter', 'Enter');
            expect((await getState()).renderedTables).toBe(1);
        });

        it('gives every character of the source the same width', async () => {
            await openDocument(surround(GRID), 0);
            await showSource();
            const widths = await browser.execute(() =>
                Array.from(document.querySelectorAll('.cm-pem-table-source')).map(line => {
                    const range = document.createRange();
                    range.selectNodeContents(line);
                    return Math.round(range.getBoundingClientRect().width);
                }));

            expect(widths).toHaveLength(GRID.length);
            expect(new Set(widths).size).toBe(1);
        });

        it('places the cursor in a clicked line of dashes', async () => {
            await openDocument(surround(MULTILINE), 0);
            await showSource();
            const line = await browser.$(
                '//div[contains(@class,"cm-pem-table-source")][starts-with(.,"------------ ---")]'
            );
            await line.click();
            await browser.pause(150);

            expect((await getState()).cursorLine).toBe('------------ ------------------');
        });

        it('shows the native table editor for a pipe table', async () => {
            await openDocument(surround(PIPE), 0);
            await showSource();
            expect(await getState()).toMatchObject({
                focusedInCell: true, nativeTables: 1, renderedTables: 0
            });

            await press('x');
            expect((await getState()).cursorLine).toContain('| xA');
            // Obsidian keeps its own hidden table, which must not take the focus.
            await setCursor(0);
            await clickCell('two');
            await press('End', 'y');
            expect(await getState()).toMatchObject({ cell: 'twoy', nativeTables: 0 });
        });

        it('visits every source line with the arrow keys', async () => {
            const lines = surround(MULTILINE);
            await openDocument(lines, 0);
            await showSource();
            await setCursor(2);
            const visited: string[] = [];
            for (let index = 3; index < lines.length; index++) {
                await browser.keys('ArrowDown');
                visited.push((await getState()).cursorLine);
            }
            expect(visited).toEqual(lines.slice(3));
        });
    });
});
