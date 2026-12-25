import type { MarkdownPostProcessorContext } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { refreshFencedDivPreviews } from '../../../src/reading-mode/features/fenced-divs/divPreviews';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { FakePreview, SectionInput } from './tables/fakePreview';

const join = (...blocks: string[]): string => blocks.join('\n\n');

const NOTE = join('before', '::: note', 'inside 1', ':::', 'after');

/** Make the sections which Obsidian would make of some blocks with blank lines in between. */
function createSections(text: string): SectionInput[] {
    const sections: SectionInput[] = [];
    const lines = text.split('\n');
    for (let start = 0; start < lines.length; start++) {
        if (!lines[start].trim()) {
            continue;
        }
        let end = start;
        while (lines[end + 1]?.trim()) {
            end++;
        }
        sections.push([createHtml(lines.slice(start, end + 1)), start, end]);
        start = end;
    }
    return sections;
}

function createHtml(lines: string[]): string {
    const [first] = lines;
    if (/^- /.test(first)) {
        const items = lines.join('\n').split(/^- /m).slice(1)
            .map(item => `<li>${item.trimEnd().split('\n').join('<br>\n')}</li>`);
        return `<ul>${items.join('')}</ul>`;
    }
    if (/^# /.test(first)) {
        return `<h1>${first.slice(2)}</h1>`;
    }
    if (first === '```') {
        return `<pre><code>${lines.slice(1, -1).join('\n')}</code></pre>`;
    }
    if (/^> /.test(first)) {
        return `<blockquote><p>${lines.map(line => line.replace(/^> /, '')).join('<br>\n')}</p></blockquote>`;
    }
    return `<p>${lines.join('<br>\n')}</p>`;
}

/** Show the structure of a preview as text, with divs in brackets. */
function describeContent(root: Element): string {
    return Array.from(root.childNodes).map(node => {
        if (!(node instanceof HTMLElement)) {
            return node.nodeType === Node.TEXT_NODE ? node.textContent?.trim() : '';
        }
        if (node.matches('.pem-fenced-div')) {
            const title = node.querySelector(':scope > .pem-fenced-div-title')?.textContent;
            const content = node.querySelector(':scope > .pem-fenced-div-content') as Element;
            return `[${title}: ${describeContent(content)}]`;
        }
        if (node.matches('ul, blockquote, h1, pre, li')) {
            return `${node.tagName.toLowerCase()}(${describeContent(node)})`;
        }
        return node.matches('p, div') ? describeContent(node) : node.textContent;
    }).filter(Boolean).join(' ');
}

describe.each([
    ['an open note', false, false],
    ['an embedded note', true, false],
    ['a card of a canvas', false, true]
])('fenced divs in %s', (_name, isEmbedded, isInCanvas) => {
    const previews: FakePreview[] = [];
    let text = '';

    const wait = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 30));
    const openNote = (): FakePreview => {
        const preview = new FakePreview(true, isEmbedded, isInCanvas);
        Object.assign(preview.app.workspace, { getActiveFile: () => ({ path: 'note.md' }) });
        Object.assign(preview.app.vault, { cachedRead: () => Promise.resolve(text) });
        document.body.append(preview.container.parentElement as HTMLElement);
        previews.push(preview);
        return preview;
    };
    const closeNotes = (): void => {
        previews.splice(0).forEach(preview => {
            preview.unload();
            preview.container.parentElement?.remove();
        });
        pluginStateManager.clearAllStates();
    };
    const show = async (preview: FakePreview, newText: string): Promise<string> => {
        text = newText;
        preview.render(text, createSections(text));
        await wait();
        return describeContent(preview.container);
    };
    const expectEdits = async (...edits: [text: string, content: string][]): Promise<void> => {
        const preview = openNote();
        const shown: string[] = [];
        for (const [edited] of edits) {
            shown.push(await show(preview, edited));
        }
        expect(shown).toEqual(edits.map(([, content]) => content));
        closeNotes();
        const [lastText, lastContent] = edits[edits.length - 1];
        expect(await show(openNote(), lastText)).toBe(lastContent);
    };

    afterEach(closeNotes);

    it('follow edits of their content and of their opening', () => expectEdits(
        [NOTE, 'before [Note: inside 1] after'],
        [NOTE.replace('inside', 'changed'), 'before [Note: changed 1] after'],
        [NOTE.replace('inside', 'changed').replace('note', 'tip'), 'before [Tip: changed 1] after'],
        [NOTE, 'before [Note: inside 1] after']
    ));

    it('follow edits of their closing', () => expectEdits(
        [NOTE, 'before [Note: inside 1] after'],
        [join('before', '::: note', 'inside 1', '::::', 'after'), 'before [Note: inside 1] after'],
        [join('before', '::: note', 'inside 1', 'after'), 'before [Note: inside 1 after]'],
        [join('before', '::: note', 'inside 1', 'after', ':::'), 'before [Note: inside 1 after]'],
        [NOTE, 'before [Note: inside 1] after'],
        [join('before', '::: note', 'inside 1', 'text', 'after'), 'before [Note: inside 1 text after]']
    ));

    it('show their content if their fences are removed', () => expectEdits(
        [NOTE, 'before [Note: inside 1] after'],
        [join('before', 'inside 1', ':::', 'after'), 'before inside 1 ::: after'],
        [NOTE, 'before [Note: inside 1] after'],
        [join('before', 'inside 1', 'after'), 'before inside 1 after'],
        [NOTE, 'before [Note: inside 1] after'],
        [join('before', 'after'), 'before after']
    ));

    it('take the lines of a paragraph apart, and put them together again', () => expectEdits(
        ['::: note\none\ntwo\n:::\nafter', '[Note: one two] after'],
        ['::: note\none\ntwo\n\n:::\nafter', '[Note: one two] after'],
        ['one\ntwo\n:::\nafter', 'one two ::: after'],
        ['::: note\none\n:::\n::: tip\ntwo\n:::', '[Note: one] [Tip: two]']
    ));

    it('follow edits of nested divs', () => expectEdits(
        [join('::: note', 'a', '::: tip', 'b', ':::', 'c', ':::', 'd'), '[Note: a [Tip: b] c] d'],
        [join('::: note', 'a', '::: tip', 'x', ':::', 'c', ':::', 'd'), '[Note: a [Tip: x] c] d'],
        [join('::: note', 'a', '::: tip', 'x', ':::', 'y', ':::', 'd'), '[Note: a [Tip: x] y] d'],
        [join('::: note', 'a', 'x', ':::', 'y', ':::', 'd'), '[Note: a x] y ::: d'],
        [join('::: note', 'a', '::: tip', 'x', 'y', ':::', 'd'), '[Note: a [Tip: x y] d]']
    ));

    it('hold every kind of block, also after edits', () => expectEdits(
        [join('::: note', '# h', '- a\n- b', '> q', '```\ncode\n```', ':::', 'z'),
            '[Note: h1(h) ul(li(a) li(b)) blockquote(q) pre(code)] z'],
        [join('::: note', '# i', '- a\n- c', '> q', '```\ncode\n```', ':::', 'z'),
            '[Note: h1(i) ul(li(a) li(c)) blockquote(q) pre(code)] z'],
        [join('# i', '- a\n- c', '> q', '```\ncode\n```', 'z'),
            'h1(i) ul(li(a) li(c)) blockquote(q) pre(code) z']
    ));

    it('end in the last line of a list or quote', () => expectEdits(
        ['::: note\n\n- a\n- b\n:::\n\nz', '[Note: ul(li(a) li(b))] z'],
        ['::: tip\n\n- a\n- b\n:::\n\nz', '[Tip: ul(li(a) li(b))] z'],
        ['::: tip\n\n- a\n:::\n- b\n\nz', '[Tip: ul(li(a))] ul(li(b)) z'],
        ['::: tip\n\n> a\n:::\n\nz', '[Tip: blockquote(a)] z'],
        ['> a\n:::\n\nz', 'blockquote(a :::) z']
    ));

    it('do not start after the text of a paragraph, like in Pandoc', () => expectEdits(
        ['::: note\na\n::: tip\nb\n:::\nc', '[Note: a ::: tip b] c'],
        ['::: note\na\n\n::: tip\nb\n:::\nc', '[Note: a [Tip: b] c]']
    ));

    it('hold tables, which are not part of other content', async () => {
        const preview = openNote();
        text = '::: note\n\nA    B\n---- ---\n1    2';
        preview.render(text, [['<p>::: note</p>', 0], ['<p>A    B</p>', 2], ['<hr>', 3], ['<p>1    2</p>', 4]]);
        await wait();
        expect(preview.container.querySelector('.pem-fenced-div-content > table')).not.toBeNull();
        expect(describeContent(preview.container)).toBe('[Note: AB12]');
    });

    it('are numbered in the order of the note', async () => {
        const theorem = (content: string): string => `::: {.theorem title="Theorem &"}\n${content}\n:::`;
        await expectEdits(
            [join(theorem('a'), theorem('b'), theorem('c')), '[Theorem 1: a] [Theorem 2: b] [Theorem 3: c]'],
            [join(theorem('a'), theorem('x'), theorem('c')), '[Theorem 1: a] [Theorem 2: x] [Theorem 3: c]'],
            [join(theorem('a'), theorem('c')), '[Theorem 1: a] [Theorem 2: c]']
        );
    });

    it('update their references in other sections', async () => {
        const div = (id: string): string => `::: {.theorem #${id} title="Theorem &"}\n${id}\n:::`;
        await expectEdits(
            [join(div('a'), div('b'), 'see @a and @b'), '[Theorem 1: a] [Theorem 2: b] see Theorem 1 and Theorem 2'],
            [join(div('b'), 'see @a and @b'), '[Theorem 1: b] see @a and Theorem 1'],
            [join(div('b'), div('a'), 'see @a and @b'), '[Theorem 1: b] [Theorem 2: a] see Theorem 2 and Theorem 1']
        );
    });

    it('update citations which refer to more than one', async () => {
        const div = (id: string): string => `::: {.x #${id} title="${id.toUpperCase()}"}\n${id}\n:::`;
        const citations = '[see @a;@b, p. 3] [@a and @b] @a [@b]';
        const preview = openNote();
        const showCitations = async (...ids: string[]): Promise<string | null | undefined> => {
            await show(preview, join(...ids.map(div), citations));
            return Array.from(preview.container.querySelectorAll('p')).pop()?.textContent;
        };
        expect(await showCitations('a', 'b')).toBe('see A; B, p. 3 A and B A; B');
        expect(await showCitations('b')).toBe(citations);
        expect(await showCitations('a')).toBe('[see @a;@b, p. 3] A and @b @a [@b]');
        expect(await showCitations('b', 'a')).toBe('see A; B, p. 3 A and B A; B');
    });

    it('do not change the references of notes which are embedded in theirs', async () => {
        const preview = openNote();
        const embed = '<p><span class="internal-embed"><span class="pem-fenced-div-reference" ' +
            'data-pandoc-div-ref="x">Theorem 7</span> @a</span></p>';
        const showWith = async (id: string): Promise<string> => {
            text = `::: {.theorem #${id} title="Theorem &"}\n\n:::\n\nx\n\n@${id}`;
            preview.render(text, [[`<p>::: {.theorem #${id} title="Theorem &"}</p>`, 0], ['<p>:::</p>', 2],
                [embed, 4], [`<p>@${id}</p>`, 6]]);
            await wait();
            return describeContent(preview.container);
        };
        expect(await showWith('a')).toBe('[Theorem 1: ] Theorem 7 @a Theorem 1');
        expect(await showWith('b')).toBe('[Theorem 1: ] Theorem 7 @a Theorem 1');
    });

    it('hold sections which are not in the document', async () => {
        const preview = openNote();
        text = NOTE;
        preview.render(text, createSections(text));
        // Obsidian removes sections which are far from the visible part of a note.
        const elements = Array.from(preview.container.children);
        elements[2].remove();
        elements[3].remove();
        await wait();

        expect(describeContent(preview.container)).toBe('before [Note: inside 1] after');
        preview.container.replaceChildren(...elements);
        expect(describeContent(preview.container)).toBe('before [Note: inside 1] after');
        expect(Array.from(preview.container.children)).toEqual(elements);
    });

    it('stay as they are when another plugin renders something in the note', async () => {
        const div = (attributes: string, content: string): string =>
            `::: {.theorem ${attributes} title="Theorem &"}\n${content}\n:::`;
        const showWithOtherContent = async (newText: string, removedSection?: number): Promise<string> => {
            const preview = openNote();
            await show(preview, newText);
            if (removedSection !== undefined) {
                preview.container.children[removedSection].remove();
            }
            const other = document.createElement('div');
            other.innerHTML = '<p>other</p>';
            preview.container.lastElementChild?.append(other);
            void processReadingMode(other, {
                sourcePath: preview.sourcePath,
                getSectionInfo: () => null,
                addChild: () => undefined
            } as unknown as MarkdownPostProcessorContext,
            createProcessorConfig({}, normalizeSettings({})), preview.app);
            await new Promise(resolve => window.setTimeout(resolve, 100));
            const content = describeContent(preview.container);
            closeNotes();
            return content;
        };
        expect(await showWithOtherContent(join(div('', 'a'), div('#b', 'b'), 'see @b')))
            .toBe('[Theorem 1: a] [Theorem 2: b] see Theorem 2 other');
        expect(await showWithOtherContent(join(div('#a', 'a'), div('#b', 'b'), 'see @b'), 0))
            .toBe('[Theorem 2: b] see Theorem 2 other');
        expect(await showWithOtherContent(join('::: note\nx\n:::', 'text\n::: note\ny', 'after')))
            .toBe('[Note: x] text ::: note y after other');
    });

    it('let Obsidian measure the sections which they change, and no others', async () => {
        const preview = openNote();
        await show(preview, NOTE);
        const [before, opening, content, closing, after] = Array.from(preview.container.children);
        expect(Array.from(preview.outdatedSections)).toEqual([opening, content, closing]);
        expect(preview.renderRequests).toBeGreaterThan(0);

        preview.outdatedSections.clear();
        await show(preview, NOTE.replace('before', 'changed'));
        expect(preview.outdatedSections.size).toBe(0);
        expect(preview.container.contains(before)).toBe(false);
        expect(preview.container.contains(after)).toBe(true);
    });

    it('let checkboxes keep the line which they toggle', async () => {
        const task = (line: number): string => `<ul><li class="task-list-item" data-line="${line}">` +
            `<input type="checkbox" data-line="${line}">x</li></ul>`;
        const preview = openNote();
        const getLines = (): (string | undefined)[] => Array.from(
            preview.container.querySelectorAll<HTMLElement>('[data-line]'), ({ dataset }) => dataset.line);
        text = '::: note\n\n- [ ] x\n\n:::';
        preview.render(text, [['<p>::: note</p>', 0], [task(0), 2], ['<p>:::</p>', 4]]);
        await wait();
        // Obsidian adds the line to the first one of the section which has the checkbox.
        expect(getLines()).toEqual(['2', '2']);

        text = '::: note\n\n\n- [ ] x\n\n:::';
        preview.render(text, [['<p>::: note</p>', 0], [task(0), 3], ['<p>:::</p>', 5]]);
        refreshFencedDivPreviews(preview.app);
        await wait();
        expect(getLines()).toEqual(['3', '3']);

        text = '- [ ] x\n\n:::';
        preview.render(text, [[task(0), 0], ['<p>:::</p>', 2]]);
        refreshFencedDivPreviews(preview.app);
        await wait();
        expect(getLines()).toEqual(['0', '0']);
    });
});
