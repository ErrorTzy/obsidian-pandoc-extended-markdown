import { describe, expect, it, jest } from '@jest/globals';

import { applyCitationPlan, toCitationTemplate, withCitedText } from '../../../../src/pandoc/core/citations/citationPlan';
import { bundledStyleValue, PANDOC_STYLE } from '../../../../src/pandoc/core/citations/styles';
import { createContext, createFileSystem, FILES, plan, VAULT_SOURCES } from './citationFixture';

const DEFAULTS = { bibliography: '${vaultDir}/References.bib' };
const LIBRARY = { bibliography: 'library.bib' };
const GBT = bundledStyleValue('china-national-standard-gb-t-7714-2025-numeric');
const IEEE = bundledStyleValue('ieee');

describe('the plan for citations', () => {
    it.each([
        ['cites nothing', 'Text', {}],
        ['only refers to a theorem', '::: {#thm .theorem}\nx\n:::\n\nBy @thm.', {}],
        ['only has references for pandoc-crossref', '@fig:a', { profile: { extraArgs: ['--filter', 'pandoc-crossref'] } }],
        ['is exported with BibLaTeX', '@rudin', { profile: { extraArgs: ['--biblatex'] } }],
        ['is exported with the old filter', '@rudin', { profile: { extraArgs: ['--filter=pandoc-citeproc'] } }],
        ['is exported with options from a file', '@rudin', { profile: { extraArgs: ['-d', 'x.yaml'] } }],
        ['is exported as a list of sources', '@rudin', { profile: { to: 'bibtex' } }],
        ['is not read with citations', '@rudin', { profile: { from: 'gfm' } }],
        ['is read without citations', '@rudin', { profile: { from: 'markdown-citations' } }]
    ])('does not exist if the note %s', async (_name, source, options) => {
        expect(await plan(source, { settings: DEFAULTS, ...options })).toBeUndefined();
    });

    it('formats citations of a note which names its sources', async () => {
        const result = (await plan('By @rudin and @hewitt.', { metadata: LIBRARY, settings: DEFAULTS }))!;

        expect(result).toMatchObject({
            keys: ['rudin', 'hewitt'], isOn: true, missing: [], problem: undefined,
            sources: [{ name: 'library.bib', path: '/vault/Papers/library.bib', origin: 'note' }],
            style: { value: PANDOC_STYLE, name: 'Chicago, author and date', origin: undefined }
        });
        expect(result.args).toEqual([
            '--citeproc', '--metadata', 'reference-section-title=References',
            '--lua-filter', '${luaFilterDir}/CitationOutput.lua'
        ]);
        expect(applyCitationPlan({ extraArgs: ['--toc'] } as never, result).extraArgs).toEqual(['--toc', ...result.args]);
    });

    it('uses the sources of the settings, and tells which ones they lack', async () => {
        const result = await plan('By @rudin and @hewitt.', { settings: DEFAULTS });
        expect(result).toMatchObject({
            isOn: true, missing: ['hewitt'], sources: [{ name: 'References.bib', origin: 'settings' }]
        });
        expect(result?.args).toEqual(expect.arrayContaining(['--bibliography', '${vaultDir}/References.bib']));
    });

    it('does not take a name for a citation if only the settings have sources', async () => {
        expect(await plan('Hello @someone', { settings: DEFAULTS })).toMatchObject({ isOn: false, args: [] });
        expect(await plan('Hello @someone', { settings: DEFAULTS, profile: { extraArgs: ['--citeproc'] } }))
            .toMatchObject({ isOn: true, missing: ['someone'] });
        // The note has a list, so that this is a mistake.
        expect(await plan('Hello @someone', { metadata: LIBRARY })).toMatchObject({ isOn: true, missing: ['someone'] });
    });

    it('suggests the file of the vault with most of the sources', async () => {
        expect(await plan('@rudin @hewitt')).toMatchObject({
            isOn: false, sources: [], suggestion: '/vault/Papers/library.bib', args: []
        });
        expect((await plan('@nobody'))?.suggestion).toBeUndefined();
    });

    it('searches the vault once for each note and each list of its files', async () => {
        const files = { ...FILES };
        const system = createFileSystem(files);
        const readText = jest.spyOn(system, 'readText');
        const paths = [...VAULT_SOURCES];
        const context = createContext(system, {}, () => paths);
        const suggest = async (source: string) => (await plan(source, { context }))?.suggestion;

        for (let count = 0; count < 3; count += 1) expect(await suggest('@rudin @hewitt')).toBe('/vault/Papers/library.bib');
        expect(readText).toHaveBeenCalledTimes(3);
        // Other sources are looked up in what is known of the files.
        expect(await suggest('@chen')).toBe('/vault/References.bib');
        expect(readText).toHaveBeenCalledTimes(3);

        files['/vault/new.bib'] = '@book{chen, title={x}}\n@book{more, title={y}}';
        paths.unshift('/vault/new.bib');
        expect(await suggest('@chen @more')).toBe('/vault/new.bib');
        expect(readText).toHaveBeenCalledTimes(4);
    });

    it('reads neither big files nor more than 40 files of the vault for a suggestion', async () => {
        const big = '/vault/big.bib';
        const system = createFileSystem({ ...FILES, [big]: '@book{rudin, title={x}}\n@book{hewitt, title={y}}\n@book{more, title={z}}' });
        const statFile = system.statFile.bind(system);
        system.statFile = async path => path === big ? { size: 60 * 1024 * 1024, modified: 1 } : statFile(path);
        const readText = jest.spyOn(system, 'readText');
        const many = Array.from({ length: 40 }, (_value, index) => `/vault/none-${index}.json`);

        expect((await plan('@rudin @hewitt @more', { context: createContext(system, {}, () => [big, ...VAULT_SOURCES]) }))
            ?.suggestion).toBe('/vault/Papers/library.bib');
        expect(readText.mock.calls.map(([path]) => path)).not.toContain(big);
        expect((await plan('@rudin', { context: createContext(system, {}, () => [...many, ...VAULT_SOURCES]) }))?.suggestion)
            .toBeUndefined();
    });

    it('does not claim that sources are missing in what it cannot read', async () => {
        for (const bibliography of ['https://example.org/x.bib', 'broken.bib', 'list.ris']) {
            const files = { '/vault/Papers/broken.bib': '@book{x', '/vault/Papers/list.ris': 'TY  - BOOK' };
            expect(await plan('@rudin', { metadata: { bibliography }, files }))
                .toMatchObject({ isOn: true, missing: [], problem: undefined });
        }
    });

    it('reads the sources in the note itself', async () => {
        expect(await plan('@a @b', { metadata: { references: [{ id: 'a' }], nocite: '@c' }, settings: DEFAULTS }))
            .toMatchObject({ missing: ['b', 'c'], sources: [{ name: 'the property “references”', origin: 'note' }] });
    });

    it('prefers the preset to the note, and the note to the settings', async () => {
        const settings = { ...DEFAULTS, style: IEEE };
        const metadata = { ...LIBRARY, csl: '/home/institute.csl' };
        expect(await plan('@rudin', { settings })).toMatchObject({ style: { value: IEEE, name: 'IEEE', origin: 'settings' } });

        const noted = await plan('@rudin', { settings, metadata });
        expect(noted?.style).toMatchObject({ value: '/home/institute.csl', name: 'Institute', origin: 'note' });
        expect(noted?.args).not.toContain('--csl');

        const preset = await plan('@rudin', { settings, metadata, profile: {
            extraArgs: ['--csl=${pluginDir}/csl/apa.csl', '--bibliography', '${vaultDir}/References.bib']
        } });
        expect(preset?.style).toMatchObject({ value: bundledStyleValue('apa'), name: 'APA', origin: 'preset' });
        expect(preset?.sources).toMatchObject([{ name: 'References.bib', origin: 'preset' }]);
        expect(await plan('@rudin', { metadata, profile: { metadata: { csl: 'false' } } }))
            .toMatchObject({ style: { value: PANDOC_STYLE, origin: 'preset' } });
    });

    it('has the Chinese standard for Chinese notes unless there is a default style', async () => {
        const chinese = '这是一个证明 [@rudin]。';
        expect((await plan(chinese, { metadata: LIBRARY }))).toMatchObject({ style: { value: GBT }, language: 'zh' });
        expect((await plan('[@rudin]', { metadata: { ...LIBRARY, lang: 'zh-CN' } }))?.args)
            .toEqual(expect.arrayContaining(['--csl', GBT, 'reference-section-title=参考文献']));
        expect((await plan(chinese, { metadata: { ...LIBRARY, lang: 'en' } }))?.style.value).toBe(PANDOC_STYLE);

        const traditional = '這是繁體中文筆記，引用 [@rudin]。';
        const title = async (source: string, lang?: string) =>
            (await plan(source, { metadata: { ...LIBRARY, lang } }))?.args.find(arg => arg.startsWith('reference-section-title='));
        expect(await title(traditional)).toBe('reference-section-title=參考文獻');
        expect(await title(chinese)).toBe('reference-section-title=参考文献');
        expect(await title(chinese, 'zh-TW')).toBe('reference-section-title=參考文獻');
        expect(await title(traditional, 'zh-CN')).toBe('reference-section-title=参考文献');
        expect(await title(traditional, 'en')).toBe('reference-section-title=References');
        expect((await plan(chinese, { metadata: LIBRARY, settings: { style: IEEE } }))?.style.value).toBe(IEEE);
        expect((await plan(chinese, { metadata: LIBRARY, settings: { style: PANDOC_STYLE } }))?.args).not.toContain('--csl');
    });

    it('waits for the files of the plugin, which are written when the export is first used', async () => {
        let isWritten = false;
        const filesReady = new Promise<void>(resolve => setTimeout(() => {
            isWritten = true;
            resolve();
        }, 20));
        // Pandoc reads the style and the filters right after the plan, also for a note which cites nothing.
        for (const source of ['@rudin', 'text']) {
            await plan(source, { context: { ...createContext(), filesReady }, metadata: LIBRARY });
            expect(isWritten).toBe(true);
        }
    });

    it('stops the export if a file is gone, or is no style', async () => {
        const gone = { ...DEFAULTS, style: '/home/gone.csl' };
        expect(await plan('@rudin', { settings: gone })).toMatchObject({
            defaultStyle: PANDOC_STYLE,
            problem: { id: 'style-missing', actions: ['choose-style', 'find-style', 'use-default-style'] }
        });
        expect((await plan('@rudin', { metadata: { ...LIBRARY, csl: '/home/text.csl' } }))?.problem)
            .toMatchObject({ id: 'style-invalid', title: 'The file “text.csl” is not a citation style.' });
        expect((await plan('@rudin', { metadata: { bibliography: 'gone.bib' }, settings: DEFAULTS }))?.problem)
            .toMatchObject({ id: 'source-missing', actions: ['find-source', 'use-default-source', 'keep-citations'] });
        // Pandoc may find it in a folder of its own.
        expect((await plan('@rudin', { metadata: { ...LIBRARY, csl: 'gone' } }))?.problem).toBeUndefined();
        expect((await plan('@rudin', { settings: gone, profile: { keepsCitations: true } }))?.problem).toBeUndefined();
    });

    it('finds files like Pandoc in the resource paths', async () => {
        const files = { '/vault/refs/a.bib': '@book{rudin, title={x}}', '/vault/refs/own.csl': '<style/>' };
        const profile = { resourcePaths: ['${currentDir}', '/none:/vault/refs'] };
        expect(await plan('@rudin', { files, profile, metadata: { bibliography: 'a.bib', csl: 'own' } }))
            .toMatchObject({ sources: [{ path: '/vault/refs/a.bib' }], problem: { id: 'style-invalid' } });
    });

    it('looks beside the note after the resource paths, and in those of the last option first', async () => {
        for (const profile of [{ resourcePaths: ['${vaultDir}/other'] }, { extraArgs: ['--resource-path', '../other'] }]) {
            expect(await plan('@rudin', { metadata: LIBRARY, profile }))
                .toMatchObject({ sources: [{ path: '/vault/Papers/library.bib' }], missing: [], problem: undefined });
        }

        const files = { ...FILES, '/vault/a/library.bib': '@book{a}', '/vault/b/library.bib': '@book{b}' };
        const first = { resourcePaths: ['/vault/a'] };
        const both = { ...first, extraArgs: ['--resource-path=/none:/vault/b'] };
        expect((await plan('@rudin', { files, metadata: LIBRARY, profile: first }))?.sources[0].path).toBe('/vault/a/library.bib');
        expect((await plan('@rudin', { files, metadata: LIBRARY, profile: both }))?.sources[0].path).toBe('/vault/b/library.bib');
    });

    it('stops the export if Pandoc would download the style', async () => {
        for (const options of [
            { metadata: { ...LIBRARY, csl: '/home/journal.csl' } },
            { metadata: LIBRARY, settings: { style: '/home/journal.csl' } }
        ]) {
            await expect(plan('@rudin', options)).resolves.toMatchObject({
                defaultStyle: PANDOC_STYLE,
                problem: {
                    id: 'style-invalid',
                    title: 'The file “journal.csl” only refers to another style.',
                    explanation: expect.stringContaining('“elsevier-harvard”'),
                    actions: ['choose-style', 'find-style', 'use-default-style']
                }
            });
        }
    });

    it.each([
        ['ends with a heading', '@rudin\n\n## Sources\n', {}],
        ['ends with an underlined heading', '@rudin\n\nSources\n---\n', {}],
        ['has a place for the list', '@rudin\n\n::: {#refs}\n:::\n\nEnd', {}],
        ['has a place with classes', '@rudin\n\n::: {.small #refs .x}\n:::\n\nEnd', {}],
        ['has a place in HTML', '@rudin\n\n<div class="x" id="refs"></div>\n\nEnd', {}],
        ['has a title for the list', '@rudin', { 'reference-section-title': 'X' }]
    ])('adds no heading if the note %s', async (_name, source, metadata) => {
        expect((await plan(source, { metadata: { ...LIBRARY, ...metadata } }))?.args).not.toContain('--metadata');
    });

    it.each([
        ['another name with “refs”', '# Cross-references {#cross-refs}\n\n@rudin'],
        ['a class with “refs”', '::: {.prefs}\nx\n:::\n\n@rudin'],
        ['another element with this name', '<div id="refs-2">x</div>\n\n@rudin'],
        ['the place only in code', '```\n::: {#refs}\n:::\n```\n`<div id="refs">`\n\n@rudin'],
        ['a heading only in code at its end', '@rudin\n\n```\n# comment\n```\n'],
        ['code which is not closed and ends like a heading', '@rudin\n\n```\n# comment\n'],
        ['code below its last heading', '@rudin\n\n# Code\n\n```\nx\n```\n']
    ])('adds the heading if the note has %s', async (_name, source) => {
        expect((await plan(source, { metadata: LIBRARY }))?.args).toContain('reference-section-title=References');
    });

    it('looks for the place of the list in a time which grows with the length of the note', async () => {
        const start = Date.now();
        for (const part of ['{', '<div ', '{#', '# a\n', 'a\n-']) await plan(`@rudin ${part.repeat(100_000)}`, { metadata: LIBRARY });
        expect(Date.now() - start).toBeLessThan(3000);
    });

    it('knows the text which a PDF gets', async () => {
        const result = await plan('@chen', { settings: { ...DEFAULTS, style: GBT } });
        expect(withCitedText('Note', result)).toMatch(/^Note\n\n一致\n.*版/);
        expect(withCitedText('Note', await plan('@rudin', { settings: DEFAULTS }))).toBe('Note\n\nAnalysis\n');
        expect(withCitedText('Note', undefined)).toBe('Note');
    });

    it('keeps the paths of settings without the folder of the vault', () => {
        const folders = { vaultDir: 'C:\\Notes', pluginDir: 'C:\\Notes/.obsidian/plugins/pem' };
        expect(toCitationTemplate('C:\\Notes\\a\\b.bib', folders)).toBe('${vaultDir}/a/b.bib');
        expect(toCitationTemplate('C:\\Notes/.obsidian/plugins/pem/csl/x.csl', folders)).toBe('${pluginDir}/csl/x.csl');
        expect(toCitationTemplate('C:\\Notes2\\b.bib', folders)).toBe('C:\\Notes2\\b.bib');
    });
});
