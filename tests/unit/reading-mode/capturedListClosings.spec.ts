import { App, MarkdownPostProcessorContext, MarkdownRenderer } from 'obsidian';

import { prepareCapturedListClosingSignatures } from '../../../src/reading-mode/features/fenced-divs/capturedListSignatures';
import type { ReadingModeContext } from '../../../src/reading-mode/pipeline/types';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';

const renderMock = MarkdownRenderer.render as jest.Mock;

describe('closings of fenced divs in lists', () => {
    /** Start lines of the lists by the lines of their closings. */
    const findStarts = async (
        source: string,
        lists: string[][]
    ): Promise<Record<number, number[]>> => {
        const root = document.createElement('div');
        root.innerHTML = lists.map(items =>
            `<ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>`).join('');
        const context = {
            element: root,
            postProcessorContext: {} as MarkdownPostProcessorContext,
            section: null,
            sectionInfo: null,
            sourcePath: 'note.md',
            app: {} as App,
            fullSource: source,
            config: createProcessorConfig({}, normalizeSettings({})),
            renderContext: { strictLineBreaks: false },
            validationLines: []
        } as unknown as ReadingModeContext;
        const signatures = await prepareCapturedListClosingSignatures(
            root, source, context, () => true);
        return Object.fromEntries(Array.from(signatures, ([line, starts]): [number, number[]] =>
            [line, Array.from(starts.keys())]).filter(([, starts]) => starts.length > 0));
    };

    beforeEach(() => {
        renderMock.mockClear();
    });

    it('finds lists with the same text as their source without rendering it', async () => {
        const source = Array.from({ length: 50 }, (_, index) =>
            `::: note\n- first ${index}\n- *second* ${index}\n:::\n`).join('\n');

        expect(await findStarts(source, [
            ['first 7', '<em>second</em> 7<br>:::'],
            ['first 30', '<em>second</em> 30<br>:::']
        ])).toEqual({ 38: [36], 153: [151] });
        expect(renderMock).not.toHaveBeenCalled();
    });

    it('finds each of several lists with the same text', async () => {
        const list = '::: note\n- same\n:::\n';
        expect(await findStarts([list, list].join('\n'), [['same<br>:::'], ['same<br>:::']]))
            .toEqual({ 2: [1], 6: [5] });
    });

    it('renders the source of other lists only once', async () => {
        const source = Array.from({ length: 4 }, (_, index) =>
            `::: note\n- [link ${index}](https://example.test)\n- last\n:::\n`).join('\n');
        const lists = [['<a href="https://example.test">link 2</a>', 'last<br>:::']];

        expect(await findStarts(source, lists)).toEqual({ 13: [11] });
        const renders = renderMock.mock.calls.length;
        expect(renders).toBeGreaterThan(0);
        expect(await findStarts(source, lists)).toEqual({ 13: [11] });
        expect(renderMock.mock.calls.length).toBe(renders);
    });

    it('finds a list whose text others have too, of which only one is still captured', async () => {
        const source = [1, 2, 3].map(index =>
            `::: note\n- [link](https://example.test/${index})\n:::\n`).join('\n') +
            '\n::: note\n- link\n:::';

        expect(await findStarts(source, [['<a href="https://example.test/2">link</a><br>:::']]))
            .toEqual({ 2: [1], 6: [5], 10: [9], 14: [13] });
    });

    it('does not render a long list from each of its items', async () => {
        const items = Array.from({ length: 100 }, (_, index) => `- item ${index}`).join('\n');
        const source = `::: note\n${items}\n\ntext\n\n- [link](https://example.test)\n- last\n:::`;

        expect(await findStarts(source, [
            ['<a href="https://example.test">link</a>', 'last<br>:::']
        ])).toEqual({ 106: [104] });
        expect(renderMock.mock.calls.length).toBeLessThan(4);
    });

    it('does not look at the lists of a note without closings', async () => {
        const read = jest.spyOn(Node.prototype, 'textContent', 'get');
        expect(await findStarts('- item\n\n- item', [['item', 'item']])).toEqual({});
        expect(read).not.toHaveBeenCalled();
        read.mockRestore();
    });
});
