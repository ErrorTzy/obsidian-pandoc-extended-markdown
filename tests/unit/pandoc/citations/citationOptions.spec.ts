import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { load } from 'js-yaml';

import { CitationLibrary } from '../../../../src/pandoc/core/citations/citationLibrary';
import { bundledStyleValue, BUNDLED_STYLES, PANDOC_STYLE } from '../../../../src/pandoc/core/citations/styles';
import { normalizePandocExportSettings } from '../../../../src/pandoc/core/settings/settings';
import { CitationOptions } from '../../../../src/pandoc/gui/obsidian/modals/CitationOptions';
import { renderPandocExportSettingsSection } from '../../../../src/pandoc/gui/obsidian/settings/pandocExportSettingsSection';
import { CitationFiles } from '../../../../src/pandoc/gui/obsidian/workspace/citationFiles';
import { clickButton, createApp, createContainer, createDependencies, createDesktop, recordNotices } from '../guiFixture';
import { createFileSystem, FILES, plan } from './citationFixture';
import type { CitationSettings } from '../../../../src/pandoc/core/citations/citationPlan';
import type { CitationChange } from '../../../../src/pandoc/core/citations/citationEdits';
import type { PlanOptions } from './citationFixture';

const DEFAULTS = { bibliography: '${vaultDir}/References.bib' };
const IEEE = bundledStyleValue('ieee');

describe('options for citations', () => {
    afterEach(() => {
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('show nothing without citations', async () => {
        const { container } = await showOptions('Text');
        expect(container.querySelector('.pem-pandoc-citations')!.children).toHaveLength(0);
    });

    it('tell what happens, and switch it off and on', async () => {
        const { changes, container, show } = await showOptions('@rudin [@chen]', { settings: DEFAULTS });
        expect(container.textContent).toContain('This note cites 2 sources. The list of references goes to the end.');
        expect(options(container)).toEqual(['References.bib (settings)', 'Browse…']);
        expect(styleButton(container).textContent)
            .toBe('Chicago, author and dateThe proof is standard (Rudin 1976, 89).');

        container.querySelector<HTMLInputElement>('.setting-item input')!.click();
        expect(changes).toEqual([{ isOn: false }]);
        await show({ settings: DEFAULTS, profile: { keepsCitations: true } });
        expect(container.textContent).toContain('They stay as written, such as [@rudin].');
        expect(container.querySelector('select')).toBeNull();
    });

    it('offer the default and other files as sources', async () => {
        const { changes, container } = await showOptions(
            '@rudin @hewitt',
            { settings: DEFAULTS, metadata: { bibliography: 'library.bib' } },
            '/x/other.bib'
        );
        expect(options(container)).toEqual(['library.bib (from the note)', 'References.bib (settings)', 'Browse…']);
        choose(container, '${vaultDir}/References.bib');
        choose(container, 'browse');
        await flush();
        expect(changes).toEqual([{ source: '${vaultDir}/References.bib' }, { source: '/x/other.bib' }]);
    });

    it('name the sources which are missing', async () => {
        const { container } = await showOptions('@rudin @hewitt', { settings: DEFAULTS });
        expect(container.querySelector('.pem-pandoc-citation-trouble')!.textContent).toBe('“hewitt” is not in ' +
            '“References.bib”. The file will say hewitt? instead. Add the source to the list, or choose another file.');
    });

    it('offer a file of the vault, and keep it for the next notes', async () => {
        const { changes, container, settings } = await showOptions('@rudin and @hewitt');
        expect(container.textContent).toContain('This note cites 2 sources, but it does not say where they are listed. ' +
            'Without a list, they stay as written, such as [@rudin].');
        clickButton(container, 'Use “library.bib”');
        await flush();
        expect(settings.pandocExport.citations.bibliography).toBe('${vaultDir}/Papers/library.bib');
        expect(changes).toEqual([{}]);
    });

    it('find a file which is gone', async () => {
        const { changes, container } = await showOptions(
            '@rudin', { metadata: { bibliography: 'gone.bib' }, settings: { style: '/home/gone.csl' } }, '/x/found.bib');
        expect(troubles(container)).toEqual(['The file “gone.bib” is gone.Find it…']);
        clickButton(container, 'Find it…');
        await flush();
        expect(changes).toEqual([{ source: '/x/found.bib' }]);
    });

    it('keep the focus and an open list if nothing has changed', async () => {
        const { container, show } = await showOptions('@rudin', { settings: DEFAULTS });
        styleButton(container).click();
        await show({ settings: DEFAULTS });
        expect(container.querySelector('[role=listbox]')).not.toBeNull();

        press(container, 'Escape');
        expect(document.activeElement).toBe(styleButton(container));
        await show({ settings: { ...DEFAULTS, style: IEEE } });
        expect(document.activeElement).toBe(styleButton(container));
        expect(styleButton(container).textContent).toContain('IEEE');
    });

    describe('for the style', () => {
        it('list the common ones with samples, and can be used with the keyboard', async () => {
            const { changes, container } = await showOptions('@rudin', { settings: DEFAULTS });
            styleButton(container).click();
            await flush();
            expect(names(container)).toEqual(BUNDLED_STYLES.map(({ name }) => name));
            expect(container.textContent).toContain('Files which you add are listed here.');
            const [first] = rows(container);
            expect(first.getAttribute('aria-selected')).toBe('true');
            expect(first.querySelector('.is-entry')!.innerHTML).toContain('<em>Principles of Mathematical Analysis</em>');
            expect(container.querySelector('a')!.getAttribute('href')).toBe('https://www.zotero.org/styles');

            search(container, 'engin');
            expect(names(container)).toEqual(['IEEE']);
            search(container, 'nothing like this');
            expect(container.textContent).toContain('No style matches “nothing like this”.');
            search(container, '');
            press(container, 'ArrowDown');
            press(container, 'ArrowDown');
            expect(container.querySelector('input[type=search]')!.getAttribute('aria-activedescendant'))
                .toBe(rows(container)[2].id);
            press(container, 'Enter');
            expect(changes).toEqual([{ style: bundledStyleValue('apa') }]);
            expect(container.querySelector('[role=listbox]')).toBeNull();
        });

        it('start with the Chinese ones for Chinese notes', async () => {
            const { container } = await showOptions('证明是标准的 [@rudin]。', { settings: DEFAULTS });
            styleButton(container).click();
            await flush();
            expect(names(container).slice(0, 5)).toEqual([
                'GB/T 7714—2025, numbers', 'GB/T 7714—2025, author and date', 'GB/T 7714—2015, numbers',
                'GB/T 7714—2015, author and date', 'Chicago, author and date'
            ]);
            expect(rows(container)[0].textContent).toContain('Default for Chinese notes.');
            expect(rows(container)[0].textContent).toContain('证明是标准的');
        });

        it('list own files, and what is wrong with them', async () => {
            const styleFiles = ['/home/institute.csl', '/home/gone.csl', '/home/text.csl'];
            const { changes, container, settings } =
                await showOptions('@rudin', { settings: { ...DEFAULTS, styleFiles } }, '/home/institute.csl');
            styleButton(container).click();
            await flush();
            const own = rows(container).slice(BUNDLED_STYLES.length);
            expect(own.map(row => row.getAttribute('aria-disabled'))).toEqual(['false', 'true', 'true']);
            expect(own[1].textContent).toContain('The file “gone.csl” is gone.');
            expect(own[2].textContent).toContain('This file is not a citation style.');
            own[1].click();
            expect(changes).toEqual([]);

            label(container, 'Find the file of gone').click();
            await flush();
            expect(settings.pandocExport.citations.styleFiles).toEqual(['/home/institute.csl', '/home/text.csl']);
            label(container, 'Remove text from the list').click();
            await flush();
            expect(settings.pandocExport.citations.styleFiles).toEqual(['/home/institute.csl']);
            rows(container)[BUNDLED_STYLES.length].click();
            expect(changes).toEqual([{ style: '/home/institute.csl' }]);
        });

        it('tell the dialog when the style in use is removed from the list', async () => {
            const { changes, container, settings } = await showOptions('@rudin', {
                settings: { ...DEFAULTS, style: '/home/institute.csl', styleFiles: ['/home/institute.csl', '/home/text.csl'] }
            });
            expect(container.querySelector('.pem-pandoc-citation-label')!.textContent).toBe('Sources from');
            styleButton(container).click();
            await flush();

            // The style of the export stays, so that the list stays open.
            label(container, 'Remove text from the list').click();
            await flush();
            expect([changes, rows(container).length > 0]).toEqual([[], true]);

            label(container, 'Remove Institute from the list').click();
            await flush();
            expect(settings.pandocExport.citations.style).toBe('');
            expect(changes).toEqual([{}]);
        });

        it('take a new file, but no other one', async () => {
            const notices = recordNotices();
            const { changes, container, desktop, settings } =
                await showOptions('@rudin', { settings: DEFAULTS }, '/home/text.csl');
            styleButton(container).click();
            clickButton(container, 'Add a .csl file…');
            await flush();
            expect(notices).toEqual(['This file is not a citation style.']);
            expect(settings.pandocExport.citations.styleFiles).toEqual([]);

            desktop.chooseFile = async () => '/home/institute.csl';
            clickButton(container, 'Add a .csl file…');
            await flush();
            expect(settings.pandocExport.citations.styleFiles).toEqual(['/home/institute.csl']);
            expect(changes).toEqual([{ style: '/home/institute.csl' }]);
        });
    });
});

describe('the settings for citations', () => {
    it('have a default file and a default style', async () => {
        const setup = createFiles({}, '/vault/References.bib');
        const container = document.body.appendChild(createContainer());
        renderPandocExportSettingsSection(setup.plugin, container, setup.dependencies);
        await flush();
        const section = container.querySelector<HTMLElement>('.pem-pandoc-citation-settings')!;
        expect(options(section)).toEqual(['No file chosen']);
        expect(styleButton(section).textContent).toBe('Automatic');

        clickButton(section, 'Browse…');
        await flush();
        expect(setup.settings.pandocExport.citations.bibliography).toBe('${vaultDir}/References.bib');
        expect(options(section)).toEqual(['No file chosen', 'References.bib']);

        styleButton(section).click();
        await flush();
        expect(names(section).slice(0, 2)).toEqual(['Automatic', 'Chicago, author and date']);
        rows(section)[1].click();
        await flush();
        expect(setup.settings.pandocExport.citations.style).toBe(PANDOC_STYLE);
        expect(styleButton(section).textContent).toContain('Chicago, author and date');
        expect(document.activeElement).toBe(styleButton(section));
        document.body.innerHTML = '';
    });

    it('show the style which is used after the one in use was removed from the list', async () => {
        const setup = createFiles({ style: '/home/institute.csl', styleFiles: ['/home/institute.csl'] });
        const container = document.body.appendChild(createContainer());
        renderPandocExportSettingsSection(setup.plugin, container, setup.dependencies);
        await flush();
        const section = container.querySelector<HTMLElement>('.pem-pandoc-citation-settings')!;
        expect(styleButton(section).getAttribute('aria-label')).toBe('Style: Institute');
        expect(section.querySelector('.pem-pandoc-citation-label')!.textContent).toBe('Sources from');

        styleButton(section).click();
        await flush();
        label(section, 'Remove Institute from the list').click();
        await flush();

        expect(setup.settings.pandocExport.citations).toMatchObject({ style: '', styleFiles: [] });
        expect(styleButton(section).getAttribute('aria-label')).toBe('Style: Automatic');
        expect(section.querySelector('.pem-pandoc-citation-note')!.textContent)
            .toBe('“GB/T 7714—2025, numbers” for notes in Chinese, and “Chicago, author and date” for all others.');
        expect(document.activeElement).toBe(styleButton(section));
        document.body.innerHTML = '';
    });

    it('keep only what can be used', () => {
        const normalize = (citations: unknown) => normalizePandocExportSettings({ citations } as never).citations;
        expect(normalize(undefined)).toEqual({ bibliography: '', style: '', styleFiles: [] });
        expect(normalize({ bibliography: 5, style: 'x', styleFiles: ['a', 3, 'a', ''] }))
            .toEqual({ bibliography: '', style: 'x', styleFiles: ['a'] });
    });
});

function createFiles(citations: Partial<CitationSettings> = {}, chosenFile?: string) {
    const pandocExport = normalizePandocExportSettings({ enabled: true });
    pandocExport.citations = { ...pandocExport.citations, ...citations };
    const settings = { pandocExport };
    const plugin = {
        app: createApp(), manifest: { id: 'pem', dir: '.obsidian/plugins/pem' }, settings, saveSettings: async () => undefined
    } as never;
    const system = createFileSystem({ ...FILES, '/x/found.bib': '', '/x/other.bib': '' });
    const desktop = createDesktop({ chooseFile: async () => chosenFile });
    const dependencies = createDependencies({ system, desktop, citationLibrary: new CitationLibrary(system, load) });
    return { dependencies, desktop, files: new CitationFiles(plugin, dependencies), plugin, settings };
}

async function showOptions(source: string, options: PlanOptions = {}, chosenFile?: string) {
    const setup = createFiles(options.settings, chosenFile);
    const changes: CitationChange[] = [];
    const container = document.body.appendChild(createContainer());
    const view = new CitationOptions(container, { files: setup.files, onChange: change => changes.push(change) });
    const show = async (shown: PlanOptions) => {
        view.show(await plan(source, shown));
        await flush();
    };
    await show(options);
    return { ...setup, changes, container, show };
}

async function flush(): Promise<void> {
    for (let index = 0; index < 30; index += 1) await Promise.resolve();
}

function styleButton(container: HTMLElement): HTMLButtonElement {
    return container.querySelector<HTMLButtonElement>('.pem-pandoc-style-picker-button')!;
}

function rows(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>('[role=option]'));
}

function names(container: HTMLElement): string[] {
    return rows(container).map(row => row.querySelector('.pem-pandoc-style-name')!.textContent!);
}

function troubles(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll('.pem-pandoc-citation-trouble'), ({ textContent }) => textContent!);
}

function options(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll('option'), ({ textContent }) => textContent!);
}

function choose(container: HTMLElement, value: string): void {
    const select = container.querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
}

function search(container: HTMLElement, text: string): void {
    const input = container.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
}

function press(container: HTMLElement, key: string): void {
    container.querySelector('input[type=search]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

function label(container: HTMLElement, text: string): HTMLElement {
    return container.querySelector<HTMLElement>(`[aria-label="${text}"]`)!;
}
