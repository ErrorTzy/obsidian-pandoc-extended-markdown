import { MarkdownPostProcessorContext } from 'obsidian';

import { normalizeExistingDefinitionLists } from '../../../src/reading-mode/features/definition-lists/normalizer';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';

describe('definition lists in embedded notes', () => {
    const config = createProcessorConfig({}, normalizeSettings({}));

    /** An embed with some lists, which are separated by other paragraphs. */
    const createEmbed = (count: number): { root: HTMLElement; source: string } => {
        const root = document.createElement('div');
        root.className = 'markdown-preview-section';
        root.innerHTML = Array.from({ length: count }, (_, index) =>
            `<div class="el-p"><p>Term ${index}<br>: Definition</p></div>` +
            '<div class="el-p"><p>text</p></div>').join('');
        const source = Array.from({ length: count }, (_, index) =>
            `Term ${index}\n: Definition\n\ntext\n`).join('\n');
        return { root, source };
    };

    const normalize = (root: HTMLElement, source: string): void => normalizeExistingDefinitionLists(
        root, {} as MarkdownPostProcessorContext, config, undefined, source);

    it('shows each list in its place, also when terms begin alike', () => {
        const { root, source } = createEmbed(12);
        normalize(root, source);
        const html = root.innerHTML;

        expect(Array.from(root.children, child => child.querySelector('dt')?.textContent ?? null))
            .toEqual(Array.from({ length: 24 }, (_, index) => index % 2 ? null : `Term ${index / 2}`));
        normalize(root, source);
        expect(root.innerHTML).toBe(html);
    });

    it.each([['raw', false], ['shown', true]])(
        'does not read all %s lists again for each one',
        (_name, areShown) => {
            const countReads = (count: number): number => {
                const { root, source } = createEmbed(count);
                if (areShown) {
                    normalize(root, source);
                }
                const read = jest.spyOn(Node.prototype, 'textContent', 'get');
                normalize(root, source);
                const reads = read.mock.calls.length;
                read.mockRestore();
                return reads;
            };

            // Twice as many lists need about twice as many reads, and not four times.
            expect(countReads(80) / countReads(40)).toBeLessThan(2.4);
        }
    );
});
