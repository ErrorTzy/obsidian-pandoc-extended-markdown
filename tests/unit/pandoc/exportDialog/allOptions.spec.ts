import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DEFAULT_EXPORT_PROFILES } from '../../../../src/pandoc/core/settings/defaultProfiles';
import type { PandocExportController } from '../../../../src/pandoc/core/export/exportController';
import type { PandocExportSettings } from '../../../../src/pandoc/core/export/types';
import type { PandocDesktopPort, PandocSystemPort } from '../../../../src/pandoc/core/ports';
import { chooseFromMenu, openExportDialog, type } from '../exportDialogFixture';
import { createRunResult, recordQuestions } from '../guiFixture';

describe('all options of the export dialog', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('sets an option with its value, and takes it back', async () => {
        const { ui } = await openAll();
        ui.showPage('layout');
        // The program for the PDF is one, too.
        expect(count(ui, 'layout')).toBe('1');
        expect(ui.control('Line spacing').placeholder).toBe('Not set');

        type(ui.control('Line spacing'), '1.25');
        expect(ui.command()).toContain('--variable=linestretch=1.25');
        expect(count(ui, 'layout')).toBe('2');
        const used = Number(count(ui, 'set'));

        type(ui.control('Line spacing'), '');
        expect(ui.command()).not.toContain('linestretch');
        type(ui.control('Line spacing'), '2');
        ui.click('Reset Line spacing');
        expect(ui.command()).not.toContain('linestretch');
        expect(count(ui, 'set')).toBe(String(used - 1));
    });

    it('agrees with the simple view', async () => {
        const { ui } = await openAll();
        ui.showPage('document');
        ui.toggle('Table of contents');
        ui.showPage('layout');
        ui.select('Paper size', 'A4');
        type(ui.control('Page margins'), '3cm');

        ui.showSimple();
        expect(ui.control('Table of contents').checked).toBe(true);
        expect(ui.valueOf('Paper size')).toBe('A4');
        expect(ui.valueOf('Margins')).toBe('Custom: 3cm');

        ui.select('Paper size', 'US Letter');
        ui.toggle('Table of contents');
        ui.showAll();
        ui.showPage('set');
        expect(ui.texts('.pem-export-option-name').slice(0, 2)).toEqual(['Page margins', 'Paper size']);
        expect(ui.valueOf('Paper size')).toBe('US Letter');
    });

    it('says what Pandoc does without an option, and explains the open one', async () => {
        const { ui } = await openAll();
        ui.showPage('document');
        expect(ui.control('Table of contents depth').placeholder).toBe('3');

        ui.click('Table of contents depth');
        expect(ui.option('Table of contents depth').textContent)
            .toContain('How many levels of headings it lists.--toc-depth, default: 3');
        type(ui.control('Table of contents depth'), '2');
        expect(ui.option('Table of contents depth').textContent).toContain('--toc-depth=2');
        ui.click('Table of contents depth');
        expect(ui.option('Table of contents depth').textContent).not.toContain('How many levels');
    });

    it('takes several values of an option which can be repeated', async () => {
        const { ui } = await openAll();
        ui.showPage('layout');
        const values = () => ui.all('.pem-export-option').filter(item => item.textContent!.startsWith('Add to the header'));
        type(values()[0].querySelector('input')!, 'a.tex');
        ui.click('Add another: Add to the header');
        expect(values()).toHaveLength(2);
        type(values()[1].querySelector('input')!, 'b.tex');
        expect(ui.command()).toMatch(/--include-in-header=a\.tex.*--include-in-header=b\.tex/);

        ui.click('Remove Add to the header');
        expect(values()).toHaveLength(1);
        expect(ui.command()).not.toContain('a.tex');
        expect(ui.command()).toContain('b.tex');
    });

    it('changes the order of filters', async () => {
        const { ui } = await openAll({ extraArgs: ['--filter=a', '--filter=b'] });
        expect(ui.command()).toMatch(/--filter=a.*--filter=b/);
        ui.click('Filter program');
        expect(ui.button('Run earlier').disabled).toBe(true);
        ui.click('Run later');
        expect(ui.command()).toMatch(/--filter=b.*--filter=a/);
    });

    describe('search', () => {
        it('finds options of all categories by plain words', async () => {
            const { ui } = await openAll();
            ui.search('heading');
            expect(ui.texts('.pem-export-heading')[0]).toMatch(/^\d+ options found$/);
            expect(ui.texts('.pem-export-option-name')).toContain('Numbered headings');

            ui.search('qqqq');
            expect(ui.find('.pem-export-list')!.textContent).toContain('Nothing found for “qqqq”.');
            ui.click('Clear search');
            expect(ui.texts('.pem-export-heading')).toEqual(['Files', 'Layout', 'Images', 'Filters']);
        });

        it('searches once for a word which is typed, and at once for Enter', async () => {
            const { ui } = await openAll();
            const input = ui.control('Search all options');
            const headings = () => ui.texts('.pem-export-heading');
            const before = headings();

            type(input, 'h');
            type(input, 'he');
            jest.advanceTimersByTime(50);
            type(input, 'heading');
            jest.advanceTimersByTime(50);
            expect(headings()).toEqual(before);
            jest.advanceTimersByTime(50);
            expect(headings()[0]).toMatch(/^\d+ options found$/);

            type(input, '--dpi=300');
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            expect(ui.command()).toContain('--dpi=300');
        });

        it('sets a typed flag with Enter, and shows it', async () => {
            const { ui } = await openAll();
            ui.search('--dpi=300');
            expect(ui.find('.pem-export-offer')!.textContent).toContain('Set “Pixels per inch” to 300');
            ui.control('Search all options').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

            expect(ui.command()).toContain('--dpi=300');
            expect(ui.option('Pixels per inch').classList).toContain('is-open');
            expect(ui.control('Search all options').value).toBe('');
            expect(document.activeElement).toBe(ui.control('Pixels per inch'));
        });

        it('takes pasted arguments, but not their files', async () => {
            const { ui } = await openAll();
            ui.search('pandoc x.md -o y.docx --toc -V papersize=a5 --sparkle');
            const offer = ui.find('.pem-export-offer')!.textContent;
            expect(offer).toContain('Set 3 options');
            expect(offer).toContain('does not know --sparkle. It is kept as you typed it.');
            expect(offer).toContain('The files and formats stay as they are.');
            ui.click('Set them');

            expect(ui.command()).toMatch(/--toc.*-V papersize=a5.*--sparkle|--sparkle/);
            expect(ui.command()).not.toContain('y.docx');
            expect(ui.texts('.pem-export-option-name').slice(0, 2)).toEqual(['Table of contents', 'Paper size']);
            expect(ui.all('.pem-export-option-key input').map(input => (input as HTMLInputElement).value)).toEqual(['--sparkle']);
        });

        it('offers only what is new in its own command, which was copied and pasted', async () => {
            const { ui } = await openAll();
            const command = ui.command();
            ui.search(command);
            expect(ui.find('.pem-export-offer')).toBeNull();

            ui.search(`${command} --toc`);
            expect(ui.find('.pem-export-offer')!.textContent).toContain('Set “Table of contents”');
            ui.control('Search all options').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            // Nothing else is there twice now.
            expect(ui.command().split(' ').sort()).toEqual([...command.split(' '), '--toc'].sort());
        });

        it('does not offer a flag without the value which it needs', async () => {
            const { ui } = await openAll();
            ui.search('--dpi');
            expect(ui.find('.pem-export-offer')).toBeNull();
            expect(ui.texts('.pem-export-option-name')).toContain('Pixels per inch');
        });
    });

    it('keeps an option which Pandoc does not know, and helps with a misspelled one', async () => {
        const { ui } = await openAll({ extraArgs: ['--toc-dept=2'] });
        expect(ui.command()).toContain('--toc-dept=2');
        expect(ui.find('.pem-export-list')!.textContent).toContain('Did you mean “Table of contents depth”?');

        ui.click('Use --toc-depth');
        expect(ui.command()).toContain('--toc-depth=2');
        expect(ui.control('Table of contents depth').value).toBe('2');
    });

    it('has a place for warnings above the options of both views, which stays as it is', async () => {
        const { ui } = await openAll();
        const warnings = ui.find('.pem-export-warnings')!;
        warnings.setText('A character will be missing.');

        ui.showSimple();
        ui.toggle('Table of contents');
        ui.chooseType('pdf');
        await jest.advanceTimersByTimeAsync(1000);

        expect(ui.find('.pem-export-warnings')).toBe(warnings);
        expect(warnings.textContent).toBe('A character will be missing.');
        const list = ui.find('.pem-export-citations')!;
        expect(warnings.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('closes only the innermost part with Escape', async () => {
        const { modal, ui } = await openAll();
        const pressEscape = () => document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        );
        ui.search('margin');
        ui.control('Search all options').focus();
        pressEscape();
        expect(ui.control('Search all options').value).toBe('');

        ui.showPage('document');
        ui.click('Table of contents depth');
        ui.control('Table of contents depth').focus();
        pressEscape();
        expect(ui.find('.pem-export-option.is-open')).toBeNull();

        const { questions } = recordQuestions();
        ui.click('Preset actions');
        chooseFromMenu('Delete');
        pressEscape();
        expect(questions[0].contentEl.childElementCount).toBe(0);
        expect(modal.contentEl.childElementCount).toBeGreaterThan(0);

        ui.click('Preset actions');
        chooseFromMenu('Rename…');
        pressEscape();
        expect(ui.find('.pem-export-presets input')).toBeNull();
        expect(modal.contentEl.childElementCount).toBeGreaterThan(0);

        ui.control('Search all options').focus();
        pressEscape();
        expect(modal.contentEl.childElementCount).toBe(0);
    });

    it('shows the files and formats first, and changes them there', async () => {
        const { ui } = await openAll();
        expect(ui.texts('.pem-export-file .pem-export-setting-name')).toEqual(['Note', 'Read the note as', 'Write as', 'Save to']);

        type(ui.find('.pem-pandoc-output-file-name-input') as HTMLInputElement, 'fixed.pdf');
        expect(ui.name().value).toBe('fixed');
    });

    it('lists every option of the command alike, with its value', async () => {
        const { ui } = await openAll({}, 'text ← 中');
        expect(ui.texts('.pem-export-option-name')).toEqual(expect.arrayContaining(['PDF program', 'Lua filter']));
        expect(ui.control('PDF program').value).toMatch(/latex$/);
        expect(ui.all('.pem-export-option').every(({ classList }) => classList.contains('is-set'))).toBe(true);
        expect(ui.find('.pem-export-list')!.textContent).not.toMatch(/automatic|added/i);

        type(ui.control('PDF program'), 'tectonic');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toContain('--pdf-engine=tectonic');
        expect(ui.command()).not.toContain('--pdf-engine=xelatex');
        ui.click('Reset PDF program');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).not.toContain('tectonic');
        expect(ui.option('PDF program')).toBeDefined();
    });

    it.each([
        ['Complete document', '--standalone', 'set'],
        ['MathML', '--mathml', 'set'],
        ['MathML', '--mathml', 'advanced'],
        ['MathJax', '--mathjax', 'advanced'],
        ['Table of contents', '--toc', 'document'],
        ['Everything in one file', '--embed-resources', 'images'],
        ['Everything in one file', '--embed-resources', 'set']
    ])('switches “%s” (%s) again and again in “%s”, with and without a pause', async (name, option, page) => {
        // Until Pandoc 3.11, the export itself adds `--mathml` for the formula.
        const runProcess = async ({ args }: { args: string[] }) =>
            createRunResult({ stdout: args[0] === '--version' ? 'pandoc 3.10.2\n' : '' });
        const { modal, ui } = await openAll({
            to: 'html', extension: '.html', standalone: true, extraArgs: ['--embed-resources']
        }, 'A $x$.', {}, { runProcess });
        const { controller } = modal as unknown as { controller: PandocExportController };
        ui.showPage(page);
        // Old options are hidden in their category.
        if (option === '--mathjax') ui.search('mathjax');
        const isUsed = () => controller.commandLine().split(' ').includes(option);
        const wasUsed = isUsed();
        for (const pause of [0, 0, 0, 1000, 1000, 1000, 1000, 0]) {
            const before = isUsed();
            ui.control(name).focus();
            ui.toggle(name);
            expect(ui.control(name).checked).toBe(!before);
            await jest.advanceTimersByTimeAsync(pause);
            expect([isUsed(), ui.control(name).checked]).toEqual([!before, !before]);
        }
        expect(isUsed()).toBe(wasUsed);
        expect(controller.presets.unsavedNames()).toEqual([]);
    });

    it('has the tools of a field inside of it, whether its line is open or not', async () => {
        const chooseFile = jest.fn(async () => '/looks/own.theme');
        const { ui } = await openAll({}, '', { chooseFile, chooseFolder: async () => '/pictures' });
        const tools = (name: string) => Array.from(ui.option(name).querySelectorAll('.pem-pandoc-field-tools button'))
            .map(button => button.getAttribute('aria-label'));
        expect(tools('Image folders')).toEqual(['Choose a folder', 'Insert a variable']);
        ui.option('Image folders').querySelector<HTMLElement>('.pem-pandoc-field-tools button')!.click();
        await jest.advanceTimersByTimeAsync(0);
        expect(ui.control('Image folders').value).toBe('/pictures');

        ui.click('Image folders');
        expect(tools('Image folders')).toEqual(['Choose a folder', 'Insert a variable']);
        expect(ui.option('Image folders').querySelector('.pem-export-option-tools')!.childElementCount).toBe(0);
        ui.showPage('layout');
        expect(tools('PDF program')).toEqual(['Choose a file', 'Insert a variable']);
        expect(tools('Line spacing')).toEqual(['Insert a variable']);

        // Known values and files are in one list.
        ui.search('syntax-highlighting');
        const name = ui.texts('.pem-export-option-name')[0];
        expect(ui.option(name).querySelectorAll('select')).toHaveLength(1);
        ui.select(name, 'Choose a file…');
        await jest.advanceTimersByTimeAsync(0);
        expect(ui.command()).toContain('--syntax-highlighting=/looks/own.theme');
    });

    it('removes a filter of the plugin like others, and brings it back', async () => {
        const { ui } = await openAll({}, '{::P1} text\n\n::: note\n:::');
        const removeFilter = (name: string) => ui.all('.pem-export-option')
            .find(row => row.querySelector('input')?.value.includes(name))!
            .querySelector<HTMLElement>('.pem-export-option-actions button')!.click();
        expect(ui.command()).toMatch(/CustomLabelReader\.lua.*FencedDivExtendedSyntax\.lua/);

        removeFilter('FencedDiv');
        expect(ui.command()).not.toContain('FencedDivExtendedSyntax.lua');
        expect(ui.command()).toMatch(/CustomLabelReader\.lua.*CustomLabelList\.lua/);
        removeFilter('CustomLabelList');
        expect(ui.command()).not.toContain('lua_filter');
        expect(ui.command()).toContain('-f markdown ');

        ui.click('Bring back removed options of the plugin');
        await jest.advanceTimersByTimeAsync(1000);
        expect(ui.command()).toMatch(/CustomLabelReader\.lua.*FencedDivExtendedSyntax\.lua.*CustomLabelList\.lua/);
        expect(ui.button('Bring back removed options of the plugin')).toBeUndefined();
    });
});

type Pandoc = Extract<PandocExportSettings['profiles'][number], { type: 'pandoc' }>;

/** Opens “All options” for a preset of the user which makes a PDF. */
async function openAll(
    profile: Partial<Pandoc> = {},
    source = '',
    desktop: Partial<PandocDesktopPort> = {},
    system: Partial<PandocSystemPort> = {}
) {
    const own = {
        id: 'own', name: 'Own', type: 'pandoc' as const, extension: '.pdf', from: 'markdown', to: 'pdf',
        resourcePaths: ['${currentDir}', '${attachmentFolderPath}', '${embedDirs}', '${vaultDir}'],
        luaFilters: ['${luaFilterDir}/CustomLabelList.lua', '${luaFilterDir}/FencedDivExtendedSyntax.lua'],
        extraArgs: [], ...profile
    };
    const opened = await openExportDialog({ preset: 'own', source, desktop, system, settings: { profiles: [own, ...DEFAULT_EXPORT_PROFILES] } });
    opened.ui.showAll();
    return opened;
}

function count(ui: Awaited<ReturnType<typeof openAll>>['ui'], page: string): string {
    return ui.find(`[data-page="${page}"] .pem-export-count`)!.textContent!;
}
