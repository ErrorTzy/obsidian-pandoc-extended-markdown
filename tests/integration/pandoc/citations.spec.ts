/**
 * @jest-environment node
 */
import { execFileSync } from 'child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import type { App, PluginManifest } from 'obsidian';
import { load } from 'js-yaml';

import { readStyleSample, sampleArgs, SAMPLE_NOTES } from '../../../src/pandoc/core/citations/styleSample';
import { bundledSample, bundledStyleValue, BUNDLED_STYLES, PANDOC_STYLE } from '../../../src/pandoc/core/citations/styles';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import type { PandocExportProfile, PandocExportResult, PandocExportSettings } from '../../../src/pandoc/core/export/types';
import type { SampleLanguage } from '../../../src/pandoc/core/citations/styles';

const ROOT = resolve(__dirname, '../../..');
const PLUGIN_DIR = '.obsidian/plugins/pem';
const LONG = 180_000;
const version = readVersion();
const itWithPandoc = version ? it : it.skip;
/** Other versions have other data for languages. */
const itWithSamePandoc = version?.startsWith('3.14') ? it : it.skip;
const itWithLatex = version && ['xelatex', 'pdflatex', 'pdftotext'].every(findTool) ? it : it.skip;

const SOURCES = `@book{rudin, author = {Rudin, Walter}, title = {Principles of Mathematical Analysis},
  publisher = {McGraw-Hill}, address = {New York}, edition = {3}, year = {1976}}
@article{chen, author = {陈, 小明}, title = {一致有界性}, journal = {数学学报}, year = {2020}}
`;
const BODY = `
# Start

::: {#thm .theorem title="Theorem &"}
A bound exists.
:::

By @thm and [see @thm], see [@rudin, p. 3].
`;
const NOTE = `---\nbibliography: library.bib\n---\n${BODY}`;

/** The formats which can be compared as text, and those of files in a container. */
const TEXT_FORMATS = [
    'asciidoc', 'beamer', 'commonmark_x-attributes', 'context', 'docbook5', 'gfm', 'html', 'ipynb', 'jats', 'latex', 'man',
    'markdown', 'mediawiki', 'opml', 'org', 'plain', 'revealjs', 'rst', 'rtf', 'textile', 'typst'
];
const FILE_FORMATS = ['docx', 'epub', 'odt', 'pptx'];

describe('citations', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'pandoc citations '));
        for (const folder of ['csl', 'lua_filter']) {
            cpSync(join(ROOT, folder), join(dir, PLUGIN_DIR, folder), { recursive: true });
        }
        writeFileSync(join(dir, 'library.bib'), SOURCES);
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    itWithPandoc.each([...TEXT_FORMATS, ...FILE_FORMATS])('are formatted in %s, and theorems are still referenced', async to => {
        const result = await exportNote(NOTE, { to, extension: '.out', standalone: true });

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.out') });
        const text = FILE_FORMATS.includes(to) ? unzip(join(dir, 'note.out')) : readFileSync(join(dir, 'note.out'), 'utf8');
        // OPML has the text in attributes.
        const words = text.replace(to === 'opml' ? /&[^;]*;/g : /<[^>]*>|\\[a-z]+/g, ' ').replace(/[\s\u00a0~]+/g, ' ');
        expect(words).toMatch(/Rudin 1976, 3/);
        expect(words).toMatch(/Theorem\W*1/);
        expect(words).toContain('References');
        expect(words).toMatch(/Principles\W+of\W+Mathematical\W+Analysis/i);
        expect(text).not.toMatch(/@(?:rudin|thm)|thm\?/);
        // Also not in the metadata of the file.
        expect(text).not.toContain(dir);
    }, LONG);

    itWithLatex.each(['pdf', 'beamer'])('are in PDF files of the format %s', async to => {
        const result = await exportNote(NOTE, { to, extension: '.pdf', standalone: true });

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        const text = readPdf();
        expect(text).toContain('Rudin 1976, 3');
        expect(text).toContain('Theorem 1');
        expect(text).toContain('References');
    }, LONG);

    itWithLatex('have their Chinese words in a PDF of an English note', async () => {
        const style = bundledStyleValue('china-national-standard-gb-t-7714-2025-numeric');
        const result = await exportNote(
            NOTE.replace('@rudin, p. 3', '@rudin; @chen'),
            { to: 'pdf', extension: '.pdf', standalone: true },
            { citations: { bibliography: '', style, styleFiles: [] } }
        );

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['3 版', '陈小明', '一致有界性', '数学学报']) expect(readPdf()).toContain(text);
    }, LONG);

    itWithPandoc('come from the settings, and have the Chinese standard in Chinese notes', async () => {
        const citations = { bibliography: '${vaultDir}/library.bib', style: '', styleFiles: [] };
        await exportNote('证明是标准的 [@rudin]。', {}, { citations });
        expect(readOutput()).toContain('[M]. 3 版. New York：McGraw-Hill，1976');
        expect(readOutput()).toContain('参考文献');

        await exportNote('证明是标准的 [@rudin]。', {}, { citations: { ...citations, style: bundledStyleValue('ieee') } });
        expect(readOutput()).toContain('W. Rudin');
    }, LONG);

    itWithPandoc('have the style of the note, and that of the preset before it', async () => {
        const note = NOTE.replace('---\n', `---\ncsl: ${PLUGIN_DIR}/csl/ieee.csl\n`);
        await exportNote(note);
        expect(readOutput()).toContain('[1, p. 3]');

        await exportNote(note, { extraArgs: ['--csl', '${pluginDir}/csl/apa.csl'] });
        expect(readOutput()).toContain('(Rudin, 1976, p. 3)');

        await exportNote(note, { metadata: { csl: 'false' } });
        expect(readOutput()).toContain('(Rudin 1976, 3)');
    }, LONG);

    itWithPandoc('stay as written without sources, if switched off, and in names which are none', async () => {
        const written = /\[@rudin, p\.\s3\]/;
        await exportNote(BODY, { to: 'markdown' });
        expect(readOutput()).toMatch(written);
        await exportNote(NOTE, { to: 'markdown', keepsCitations: true });
        expect(readOutput()).toMatch(written);
        await exportNote('Hello @someone', { to: 'plain' }, {
            citations: { bibliography: '${vaultDir}/library.bib', style: '', styleFiles: [] }
        });
        expect(readOutput().trim()).toBe('Hello @someone');
    }, LONG);

    itWithPandoc('put the list where the note has a place, or a heading at the end', async () => {
        await exportNote(`${NOTE}\n# Sources\n`, { to: 'plain' });
        expect(readOutput()).not.toContain('References');
        await exportNote(`${NOTE}\n::: {#refs}\n:::\n\nThe end\n`, { to: 'plain' });
        expect(readOutput()).toMatch(/McGraw-Hill\.\s+The end/);
        expect(readOutput()).not.toContain('References');
    }, LONG);

    itWithPandoc('write nothing if the file of the style or of the sources is gone', async () => {
        const gone = join(dir, 'styles', 'institute.csl');
        const style = await exportNote(NOTE, { extraArgs: ['--csl', gone], outputPath: '${currentDir}/new/note.txt' });
        expect(style.problem).toMatchObject({
            id: 'style-missing', title: 'The file “institute.csl” is gone.',
            actions: ['choose-style', 'find-style', 'use-default-style']
        });
        expect(existsSync(join(dir, 'new'))).toBe(false);
        await exportSolved(style, 'use-default-style');
        expect(readFileSync(join(dir, 'new/note.txt'), 'utf8')).toContain('Rudin 1976');

        rmSync(join(dir, 'library.bib'));
        const source = await exportNote(NOTE);
        expect(source.problem).toMatchObject({ id: 'source-missing', actions: ['find-source', 'keep-citations'] });
        expect(existsSync(join(dir, 'note.txt'))).toBe(false);
        await exportSolved(source, 'keep-citations');
        expect(readOutput()).toMatch(/\[@rudin, p\.\s3\]/);
    }, LONG);

    itWithPandoc('explain a style which only Pandoc could look for, and broken sources', async () => {
        const style = await exportNote(NOTE.replace('---\n', '---\ncsl: institute.csl\n'));
        expect(style.problem?.id).toBe('style-missing');
        expect(existsSync(join(dir, 'note.txt'))).toBe(false);
        await exportSolved(style, 'use-default-style');
        expect(readOutput()).toContain('Rudin 1976');

        writeFileSync(join(dir, 'library.bib'), '@book{rudin, title = {x}\n@book{');
        const source = await exportNote(NOTE);
        expect(source.problem).toMatchObject({
            id: 'source-invalid', title: '“library.bib” cannot be read as a list of sources.'
        });
    }, LONG);

    itWithPandoc('tell which sources are missing after the export', async () => {
        const result = await exportNote(NOTE.replace('@rudin', '@rudin; @hewitt'));
        expect(result).toMatchObject({ ok: true, problem: { id: 'sources-unknown' } });
        expect(result.problem?.explanation).toContain('“hewitt”');
        expect(readOutput()).toContain('hewitt?');
    }, LONG);

    itWithSamePandoc.each(BUNDLED_STYLES.flatMap(({ id }) => [[id, 'en'], [id, 'zh']] as Array<[string, SampleLanguage]>))(
        'have a current sample of %s in %s', (id, language) => {
            const notePath = join(dir, 'sample.md');
            writeFileSync(notePath, SAMPLE_NOTES[language]);
            const stylePath = id === PANDOC_STYLE ? undefined : join(ROOT, `csl/${id}.csl`);
            const json = execFileSync('pandoc', sampleArgs(notePath, stylePath), { encoding: 'utf8' });
            expect(readStyleSample(json)).toEqual(bundledSample(id, language));
        }, LONG);

    async function exportNote(
        text: string,
        profile: Partial<PandocExportProfile> = {},
        settings: Partial<PandocExportSettings> = {}
    ): Promise<PandocExportResult> {
        writeFileSync(join(dir, 'note.md'), text);
        return createManager(text, settings).exportFile({
            currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
            outputFolder: dir,
            profile: {
                id: 'test', name: 'Test', type: 'pandoc', extension: '.txt', to: 'plain', extraArgs: ['--wrap=none'],
                luaFilters: ['CustomLabelReader', 'FencedDivExtendedSyntax', 'CustomLabelList']
                    .map(name => `\${luaFilterDir}/${name}.lua`),
                ...profile
            }
        });
    }

    async function exportSolved(result: PandocExportResult, action: Parameters<NonNullable<PandocExportResult['solve']>>[0]) {
        const run = await result.solve!(action);
        expect(await run!(new AbortController().signal)).toMatchObject({ ok: true });
    }

    function createManager(text: string, settings: Partial<PandocExportSettings>): PandocExportManager {
        const properties = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1];
        const pandocExport = normalizePandocExportSettings({
            enabled: true, openOutputFile: false, revealOutputFile: false, showOverwriteConfirmation: false, ...settings
        });
        const app = {
            vault: {
                adapter: { getBasePath: () => dir, getFullPath: (path: string) => join(dir, path) },
                config: {}, configDir: '.obsidian', getFiles: () => []
            },
            metadataCache: {
                getCache: () => ({ frontmatter: properties ? load(properties) : undefined }),
                getFirstLinkpathDest: () => null
            }
        } as unknown as App;
        const plugin = {
            app, manifest: { id: 'pem', dir: PLUGIN_DIR } as PluginManifest,
            settings: { pandocExport }, saveSettings: async () => undefined
        };
        return new PandocExportManager(plugin as never, createPandocDependencies());
    }

    function readOutput(): string {
        return readFileSync(join(dir, 'note.txt'), 'utf8');
    }

    function readPdf(): string {
        return execFileSync('pdftotext', [join(dir, 'note.pdf'), '-'], { encoding: 'utf8' });
    }

    function unzip(path: string): string {
        const target = join(dir, 'unzipped');
        mkdirSync(target);
        execFileSync('unzip', ['-q', path, '-d', target]);
        return readdirSync(target, { recursive: true, encoding: 'utf8' })
            .filter(name => /\.x?html$|\.xml$/.test(name))
            .map(name => readFileSync(join(target, name), 'utf8'))
            .join('\n');
    }
});

function readVersion(): string | undefined {
    try {
        return /^pandoc (\S+)/.exec(execFileSync('pandoc', ['--version'], { encoding: 'utf8' }))?.[1];
    } catch {
        return undefined;
    }
}

function findTool(name: string): boolean {
    try {
        execFileSync('which', [name]);
        return true;
    } catch {
        return false;
    }
}
