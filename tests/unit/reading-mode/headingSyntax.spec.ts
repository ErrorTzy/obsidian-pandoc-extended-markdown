import { processReadingMode } from '../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { FakePreview, createApp } from './tables/fakePreview';

const config = createProcessorConfig(DEFAULT_SETTINGS);

describe('Pandoc syntax in headings', () => {
    afterEach(() => document.body.replaceChildren());

    it('shows the inline syntax which Pandoc reads in them', async () => {
        const preview = new FakePreview(true);
        document.body.append(preview.container.parentElement as HTMLElement);
        const heading = 'A (@a) @fig {::P(#b)} ^x^ H~2~O -- y';
        preview.render(
            `# ${heading}\n\n(@a) x\n\n::: {#fig .theorem}\nx\n:::\n\n{::P(#b)} y`,
            [
                [`<h1>${heading}</h1>`, 0, 0],
                ['<p>(@a) x</p>', 2, 2],
                ['<p>::: {#fig .theorem}<br>\nx<br>\n:::</p>', 4, 6],
                ['<p>{::P(#b)} y</p>', 8, 8]
            ]
        );
        await new Promise(resolve => window.setTimeout(resolve, 30));

        const element = preview.container.querySelector('h1');
        expect(element?.textContent).toBe('A (1) Theorem (P1) x H2O \u2013 y');
        expect(element?.querySelector('sup')?.textContent).toBe('x');
        expect(element?.querySelector('sub')?.textContent).toBe('2');
        preview.unload();
    });

    it('does not read items in them', () => {
        const element = document.createElement('div');
        element.innerHTML = '<h2>a) x</h2><h2>(@) y</h2>';
        void processReadingMode(element, {
            sourcePath: 'a.md', getSectionInfo: () => ({ text: '## a) x\n## (@) y', lineStart: 0, lineEnd: 1 })
        } as never, config, createApp());
        expect(element.innerHTML).toBe('<h2>a) x</h2><h2>(@) y</h2>');
    });

    it('keeps the name of a printed note, which is no Markdown', async () => {
        document.body.innerHTML = '<div class="print"><div class="markdown-preview-view">' +
            '<h1>A -- B 2^3^</h1><div><h1>C -- D</h1></div></div></div>';
        const element = document.querySelector('.markdown-preview-view') as HTMLElement;
        await processReadingMode(
            element, { sourcePath: 'a.md', getSectionInfo: () => null } as never, config, createApp());
        expect(Array.from(element.querySelectorAll('h1'), title => title.textContent))
            .toEqual(['A -- B 2^3^', 'C \u2013 D']);
    });
});
