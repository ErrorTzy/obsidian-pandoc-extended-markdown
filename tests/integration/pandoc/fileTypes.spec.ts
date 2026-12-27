/**
 * @jest-environment node
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { strFromU8, unzipSync } from 'fflate';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { copyPluginFiles, createRealManager } from './managerFixture';
import { itWithPandoc } from './tools';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';

/** Whatever is loaded from the internet fails with it. */
const OFFLINE = Object.fromEntries(['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'all_proxy']
    .map(name => [name, 'http://127.0.0.1:9']));

const SIMPLE_TABLE = `  Right     Left     Center     Default
-------     ------ ----------   -------
   1aa2     12aa      aa12          12
    123     123      123aa         123
`;
const MULTILINE_TABLE = `--------------------------------------------------------------
 Centered   Default            Right Left Alignedaaa
  Header    Aligneda         Aligned
----------- -------  --------------- -------------------------
$First$aaa  rowaaa           1aa2aa. 0 Example of a row that
                                     spans multiple lines.a

 Secondaa   row               5.0aaa Here's another one. Note
                                     the blank line between
                                     rows.
--------------------------------------------------------------
`;
const GRID_TABLE = '+-----+-----+\n| a   | b   |\n+=====+=====+\n| 1   | 2   |\n+-----+-----+\n';
const PIPE_TABLE = '| xxx | xxx |\n| --- | --- |\n| aaa | aaa |\n';
const CODE = '```\none\ntwo\nthree\nfour\n```\n';
const NOTE = [CODE, SIMPLE_TABLE, CODE, MULTILINE_TABLE, GRID_TABLE, PIPE_TABLE].join('\n');

describe('export with the built-in presets', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'pandoc files '));
        copyPluginFiles(dir, 'lua_filter');
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    itWithPandoc.each([
        ['docx', '.docx', /<w:tbl>/g],
        ['odt', '.odt', /<table:table /g],
        ['pptx', '.pptx', /<a:tbl>/g],
        ['html', '.html', /<table\b/g],
        ['web-slides', '.html', /<table\b/g],
        ['latex', '.tex', /\\begin\{longtable\}/g]
    ])('has all kinds of tables in %s, without the internet', async (id, extension, table) => {
        const text = (await exportNote(id, extension, NOTE)).replace(/<script\b[\s\S]*?<\/script>/g, '');
        expect(text.match(table)).toHaveLength(4);
    }, 60_000);

    itWithPandoc('puts reveal.js into web slides, with every theme that can be chosen', async () => {
        for (const theme of ['black', 'white', 'beige', 'serif', 'night', 'solarized', 'moon']) {
            const html = await exportNote('web-slides', '.html', '# One\n\ntext\n', ['-V', `theme=${theme}`]);
            expect(html).toContain('Reveal.initialize');
            expect(html).toContain('Hakim El Hattab');
            expect(html).not.toMatch(/(?:src|href)="(?:https?:|reveal\.js)|@import/);
        }
    }, 60_000);

    itWithPandoc('writes formulas which need no script', async () => {
        const html = await exportNote('html', '.html', 'A formula $x^2$.\n');
        expect(html).toContain('<math');
        expect(html).not.toContain('<script');
    }, 60_000);

    itWithPandoc('draws lines around tables in Word', async () => {
        const text = await exportNote('docx', '.docx', PIPE_TABLE);
        expect(text).toMatch(/w:styleId="Table"(?:(?!<\/w:style>)[\s\S])*<w:tblBorders><w:top w:val="single"/);
    }, 60_000);

    itWithPandoc('starts a new slide between long code and a table', async () => {
        const files = Object.entries(await exportFiles('pptx', '.pptx', `# Title\n\n${CODE}\n${PIPE_TABLE}\n${CODE}`));
        const slides = files.filter(([name]) => /slides\/slide\d+\.xml$/.test(name)).map(([, text]) => text);
        const hasBoth = (text: string) => text.includes('<a:tbl>') && text.includes('three');
        expect(slides.filter(text => text.includes('<a:tbl>'))).toHaveLength(1);
        expect(slides.some(hasBoth)).toBe(false);
    }, 60_000);

    itWithPandoc('starts it also if a lower heading is between them, which starts no slide', async () => {
        const note = `## Slide\n\n${CODE}\n### Sub heading\n\n${PIPE_TABLE}\n## Next\n\ntext\n`;
        const files = Object.entries(await exportFiles('pptx', '.pptx', note));
        const slides = files.filter(([name]) => /slides\/slide\d+\.xml$/.test(name)).map(([, text]) => text);
        expect(slides).toHaveLength(3);
        expect(slides.some(text => text.includes('<a:tbl>') && text.includes('three'))).toBe(false);
    }, 60_000);

    itWithPandoc('reads what Obsidian knows and Pandoc has switched off', async () => {
        const html = await exportNote('html', '.html', 'A ==marked== word:\n- item\n\nhttps://example.org and [[Other|this]]\n');
        expect(html).toMatch(/<mark>marked<\/mark>/);
        expect(html).toMatch(/<li>\s*item/);
        expect(html).toMatch(/<a\s+href="https:\/\/example.org"/);
        expect(html).toMatch(/<a\s+href="Other"[^>]*>this/);
    }, 60_000);

    async function exportNote(id: string, extension: string, text: string, args?: string[]): Promise<string> {
        const files = await exportFiles(id, extension, text, args);
        return Object.values(files).join('\n');
    }

    /** The text of the file, or of all files in it. */
    async function exportFiles(
        id: string, extension: string, text: string, args: string[] = []
    ): Promise<Record<string, string>> {
        writeFileSync(join(dir, 'note.md'), text);
        const stored = normalizePandocExportSettings().profiles
            .find(profile => profile.id === id) as Extract<ExportProfile, { type: 'pandoc' }>;
        const result = await createRealManager(dir, { settings: { env: OFFLINE } }).exportFile({
            currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
            profile: { ...stored, extraArgs: [...(stored.extraArgs ?? []), ...args] },
            outputFolder: dir
        });
        const path = join(dir, `note${extension}`);
        expect({ ok: result.ok, error: result.error, problem: result.problem, exists: existsSync(path) })
            .toEqual({ ok: true, error: undefined, problem: undefined, exists: true });
        const data = readFileSync(path);
        if (!['.docx', '.odt', '.pptx'].includes(extension)) return { file: data.toString('utf8') };
        return Object.fromEntries(Object.entries(unzipSync(data))
            .filter(([name]) => name.endsWith('.xml')).map(([name, content]) => [name, strFromU8(content)]));
    }
});
