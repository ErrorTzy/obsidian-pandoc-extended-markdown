import { TFile } from 'obsidian';

import type { MarkdownPostProcessorContext } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { SettingSwitches, normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { FakePreview, createApp, settle } from './tables/fakePreview';

const theorem = (id: string, content: string): string =>
    `::: {.theorem #${id} title="Theorem &"}\n${content}\n:::`;
const NOTE = [theorem('a', 'x'), theorem('b', 'y')].join('\n\n');

/**
 * Such as a callout in the editor, or what another plugin renders. Obsidian does not tell where
 * it comes from, so only its own text can tell which divs it has.
 */
describe('fenced divs in elements without a source', () => {
    /** Show the structure of an element as text, with divs in brackets. */
    const describeContent = (root: Node): string => Array.from(root.childNodes).map(node => {
        if (!(node instanceof HTMLElement)) {
            return node.textContent?.trim();
        }
        const content = node.querySelector(':scope > .pem-fenced-div-content');
        const title = node.querySelector(':scope > .pem-fenced-div-title')?.textContent ?? '';
        return content ? `[${title}: ${describeContent(content)}]`
            : node.matches('ul, ol, li, blockquote, pre')
                ? `${node.tagName.toLowerCase()}(${describeContent(node)})`
                : describeContent(node);
    }).filter(Boolean).join(' ');

    const show = async (
        html: string,
        settings: Partial<SettingSwitches> = {},
        sourcePath = 'note.md'
    ): Promise<HTMLElement> => {
        const app = createApp();
        Object.assign(app.vault, {
            getAbstractFileByPath: (path: string) => path === 'note.md' ? new TFile(path) : null,
            cachedRead: () => Promise.resolve(NOTE)
        });
        const element = document.createElement('div');
        element.innerHTML = html;
        await processReadingMode(
            element,
            { sourcePath, getSectionInfo: () => null } as unknown as MarkdownPostProcessorContext,
            createProcessorConfig(normalizeSettings(settings)),
            app
        );
        return element;
    };

    afterEach(() => pluginStateManager.clearAllStates());

    it.each([
        ['<p>x</p><p>::: note</p><p>in</p><p>:::</p><p>y</p>', 'x [Note: in] y'],
        ['<p>::: note<br>\nin<br>\n:::<br>\ny</p>', '[Note: in] y'],
        ['<p>::: a</p><p>::: b<br>x</p><ul><li>y<ul><li>z<br>:::</li></ul></li></ul><p>:::</p><p>v</p>',
            '[A: [B: x ul(li(y ul(li(z))))]] v'],
        ['<p>::: a</p><ol><li><p>x</p></li><li><p>y<br>:::</p></li><li><p>z</p></li></ol>',
            '[A: ol(li(x) li(y))] ol(li(z))'],
        ['<p>::: a</p><blockquote><p>x<br>:::</p></blockquote><p>y</p>', '[A: blockquote(x)] y'],
        ['<p>::: a</p><p>x</p>', '[A: x]'],
        ['<blockquote><p>::: a<br>x</p><p>:::</p><p>y</p></blockquote>', 'blockquote([A: x] y)'],
        ['<div class="callout"><div class="callout-title">T</div><div class="callout-content">' +
            '<p>::: a<br>x<br>:::</p></div></div>', 'T [A: x]']
    ])('are shown: %s', async (html, content) => {
        expect(describeContent(await show(html))).toBe(content);
    });

    it.each([
        ['<p>x<br>::: a</p><p>:::</p>', 'x ::: a :::'],
        ['<pre><code>::: a</code></pre><p>:::</p>', 'pre(::: a) :::'],
        ['<p><code>::: a</code></p>', '::: a'],
        ['<p><span class="internal-embed">::: a</span></p>', '::: a']
    ])('do not start where Pandoc or Obsidian read text: %s', async (html, content) => {
        expect(describeContent(await show(html))).toBe(content);
    });

    it('do not end before a rule which code or a comment looks like', async () => {
        expect(describeContent(await show('<p>::: a</p><p>use <code>%%</code></p><pre>:::</pre><p>:::</p><p>x</p>')))
            .toBe('[A: use %% pre(:::)] x');
    });

    it('have the numbers of their note, whose references are shown too', async () => {
        const html = '<p>::: {.theorem #b title="Theorem &amp;"}<br>y<br>:::</p><p>@a, @b</p>';
        expect(describeContent(await show(html))).toBe('[Theorem 2: y] Theorem 1 , Theorem 2');
        expect(describeContent(await show(html, {}, 'other.md'))).toBe('[Theorem 1: y] @a, Theorem 1');
    });

    it('do not change what is known about their note', async () => {
        const preview = new FakePreview();
        preview.render('::: {#open title="Open"}\nx\n:::', [['<p>::: {#open title="Open"}<br>x<br>:::</p>', 0, 2]]);
        await settle();
        const element = await show('<p>::: {.theorem #x title="Theorem &amp;"}<br>y<br>:::</p><p>@open, @x</p>');
        preview.unload();

        expect(describeContent(element)).toBe('[Theorem 1: y] Open , Theorem 1');
        expect(Array.from(pluginStateManager.getDocumentCounters('note.md').fencedDivLabels.keys()))
            .toEqual(['open']);
    });

    it('stay text if they are turned off', async () => {
        const html = '<p>::: note<br>in<br>:::</p>';
        expect(describeContent(await show(html, { enableFencedDivs: false }))).toBe('::: note in :::');
        expect(describeContent(await show(html, { enableReadableFencedDivSyntax: false }))).toBe('[Note: in]');
        expect(describeContent(await show(html.replace('note', 'My note'), { enableReadableFencedDivSyntax: false })))
            .toBe('::: My note in :::');
    });

    it('do not read the text of deeply nested lists again for each level', async () => {
        const countReads = async (depth: number): Promise<number> => {
            const read = jest.spyOn(Node.prototype, 'textContent', 'get');
            await show(`<p>::: a</p>${'<ul><li>x'.repeat(depth)}`);
            const reads = read.mock.calls.length;
            read.mockRestore();
            return reads;
        };
        // Twice as many levels need about twice as many reads, and not four times.
        expect(await countReads(240) / await countReads(120)).toBeLessThan(3.2);
    });
});
