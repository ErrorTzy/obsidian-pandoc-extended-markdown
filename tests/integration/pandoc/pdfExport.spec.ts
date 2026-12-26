/**
 * @jest-environment node
 */
import { execFileSync } from 'child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import type { App, PluginManifest } from 'obsidian';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import type { PandocExportResult, PandocExportSettings } from '../../../src/pandoc/core/export/types';

const TOOLS = ['pandoc', 'pdflatex', 'xelatex', 'lualatex', 'pdftotext', 'pdffonts', 'pdfimages', 'pdfinfo', 'fc-list'];
const LUA_FILTERS = resolve(__dirname, '../../../lua_filter');
const PLUGIN_DIR = '.obsidian/plugins/pem';
const LONG = 180_000;
const itWithLatex = TOOLS.every(findTool) && hasFont('Noto Serif CJK SC') && hasFont('DejaVu Serif') &&
    hasFont('Noto Color Emoji') && hasFont('Noto Serif Thai') && hasFont('Noto Serif Devanagari') ? it : it.skip;

const CHINESE = '---\ntitle: 中文标题\n---\n\n# 第一章\n\n这是**重点**，还有 `代码` 和公式 $x^2$。\n';

describe('PDF files of the built-in preset', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'pandoc pdf '));
        cpSync(LUA_FILTERS, join(dir, PLUGIN_DIR, 'lua_filter'), { recursive: true });
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    itWithLatex('are made with pdfLaTeX if its fonts are enough', async () => {
        const result = await exportNote('# Café\n\nSimple text with $x^2$.\n');

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        expect(readPdf()).toContain('Simple text');
        expect(pdfInfo()).toContain('pdfTeX');
    }, LONG);

    itWithLatex('have Chinese text in the font which the user has chosen', async () => {
        const result = await exportNote(CHINESE, { settings: { pdfFonts: { 'zh-Hans': 'Noto Sans CJK SC' } } });

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['中文标题', '第一章', '重点', '代码']) expect(readPdf()).toContain(text);
        expect(pdfFonts()).toContain('NotoSansCJK');
        expect(pdfFonts()).not.toContain('NotoSerifCJK');
    }, LONG);

    itWithLatex('have Chinese text without XeLaTeX', async () => {
        const result = await exportNote(CHINESE, {
            settings: { env: { PATH: createPath('pandoc', 'pdflatex', 'lualatex') } }
        });

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['中文标题', '第一章', '重点', '代码']) expect(readPdf()).toContain(text);
        expect(pdfFonts()).toContain('NotoSerifCJK');
    }, LONG);

    itWithLatex('have several scripts at once', async () => {
        const result = await exportNote('中文 and Привет, мир! And Ελληνικά → `код`.\n');

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['中文', 'Привет', 'Ελληνικά', 'код']) expect(readPdf()).toContain(text);
    }, LONG);

    itWithLatex('have emoji, and scripts whose letters change their shape', async () => {
        const result = await exportNote('Text 😀 with ไทย, नमस्ते and `😀`.\n');

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['Text', 'ไทย']) expect(readPdf()).toContain(text);
        expect(pdfFonts()).toContain('Devanagari');
        // Emoji with colors are images.
        expect(execFileSync('pdfimages', ['-list', join(dir, 'note.pdf')], { encoding: 'utf8' })).toContain('image');
    }, LONG);

    itWithLatex('use the font which the properties of the note name', async () => {
        const result = await exportNote(`---\nCJKmainfont: Noto Sans CJK SC\n---\n\n中文\n`, {
            settings: { pdfFonts: { 'zh-Hans': 'Noto Serif CJK SC' } }
        });

        expect(result.ok).toBe(true);
        expect(pdfFonts()).toContain('NotoSansCJK');
    }, LONG);

    itWithLatex('are explained if the engine of the preset cannot make them', async () => {
        const settings = normalizePandocExportSettings();
        const profiles = settings.profiles.map(profile =>
            profile.id === 'pdf' && profile.type === 'pandoc' ? { ...profile, extraArgs: ['--pdf-engine=pdflatex'] } : profile);
        const result = await exportNote(CHINESE, {
            settings: { profiles, presetsVersion: settings.presetsVersion }
        });

        expect(result.ok).toBe(false);
        expect(result.problem).toMatchObject({ id: 'characters-missing', actions: ['use-automatic', 'copy-details'] });
        expect(result.problem?.details).toContain('\n');

        const retry = await result.solve!('use-automatic');
        await expect(retry!(new AbortController().signal)).resolves.toMatchObject({ ok: true });
        expect(readPdf()).toContain('第一章');
    }, LONG);

    itWithLatex('take characters which the font of the user lacks from another font', async () => {
        const text = '---\nmainfont: Noto Sans Thai\n---\n\nПривет ไทย\n';

        expect((await plan(text))?.warning).toBeUndefined();
        expect(await exportNote(text)).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const word of ['Привет', 'ไทย']) expect(readPdf()).toContain(word);
    }, LONG);

    itWithLatex('can be made with the engine which a package needs, after LaTeX has said so', async () => {
        const result = await exportNote(
            '---\nheader-includes: |\n  \\usepackage{iftex}\n  \\RequireXeTeX\n---\n\nText and $速度 = 5$ 😀\n'
        );
        expect(result).toMatchObject({
            ok: false,
            problem: { id: 'engine-incompatible', actions: ['use-xelatex', 'copy-details'] }
        });

        const retry = await result.solve!('use-xelatex');
        await expect(retry!(new AbortController().signal))
            .resolves.toMatchObject({ ok: true, problem: { id: 'characters-missing' } });
        expect(pdfInfo()).toContain('xdvipdfmx');
    }, LONG);

    itWithLatex('need LaTeX', async () => {
        const settings = { env: { PATH: createPath('pandoc') } };

        for (const presetId of ['pdf', 'pdf-slides']) {
            expect(await exportNote('Text\n', { settings, presetId }))
                .toMatchObject({ ok: false, problem: { id: 'latex-missing' } });
        }
    }, LONG);

    itWithLatex('can be slides, also with Chinese text', async () => {
        const result = await exportNote(`${CHINESE}\n# 第二章\n\n- 甲\n- 乙\n`, { presetId: 'pdf-slides' });

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['中文标题', '第一章', '第二章', '乙']) expect(readPdf()).toContain(text);
        expect(pdfFonts()).toContain('NotoSerifCJK');
        // The title and two slides, which are wider than those of 4:3.
        expect(pdfInfo()).toMatch(/Pages: +3\n/);
        expect(pdfInfo()).toMatch(/Page size: +453\.\d+ x 255\.\d+ pts/);
    }, LONG);

    interface ExportOptions {
        settings?: Partial<PandocExportSettings>;
        presetId?: string;
    }

    function plan(text: string, options?: ExportOptions) {
        const { manager, request } = createExport(text, options);
        return manager.planPdf(request, text);
    }

    function exportNote(text: string, options?: ExportOptions): Promise<PandocExportResult> {
        const { manager, request } = createExport(text, options);
        return manager.exportFile(request);
    }

    function createExport(text: string, { settings = {}, presetId = 'pdf' }: ExportOptions = {}) {
        writeFileSync(join(dir, 'note.md'), text);
        const pandocExport = normalizePandocExportSettings({ enabled: true, afterExport: 'message', ...settings });
        const manager = new PandocExportManager({
            app: createApp(dir, text),
            manifest: { id: 'pem', dir: PLUGIN_DIR } as PluginManifest,
            settings: { pandocExport },
            saveSettings: async () => undefined
        }, createPandocDependencies());

        return {
            manager,
            request: {
                currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
                outputFolder: dir,
                profile: pandocExport.profiles.find(({ id }) => id === presetId)!
            }
        };
    }

    /** A folder with only these programs. */
    function createPath(...names: string[]): string {
        const folder = join(dir, 'bin');
        mkdirSync(folder);
        for (const name of names) symlinkSync(findTool(name)!, join(folder, name));
        return folder;
    }

    function readPdf(): string {
        return execFileSync('pdftotext', [join(dir, 'note.pdf'), '-'], { encoding: 'utf8' });
    }

    function pdfFonts(): string {
        return execFileSync('pdffonts', [join(dir, 'note.pdf')], { encoding: 'utf8' });
    }

    function pdfInfo(): string {
        return execFileSync('pdfinfo', [join(dir, 'note.pdf')], { encoding: 'utf8' });
    }
});

function findTool(name: string): string | undefined {
    try {
        return execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
        return undefined;
    }
}

function hasFont(family: string): boolean {
    return execFileSync('fc-list', [family, 'family'], { encoding: 'utf8' }).trim() !== '';
}

function createApp(vaultDir: string, text: string): App {
    const properties = Array.from(text.matchAll(/^([\w-]+): (.+)$/gm), ([, key, value]) => [key, value]);
    return {
        vault: {
            configDir: '.obsidian',
            adapter: { getBasePath: () => vaultDir, getFullPath: (path: string) => join(vaultDir, path) },
            config: { attachmentFolderPath: '/' }
        },
        metadataCache: {
            getCache: () => ({ frontmatter: Object.fromEntries(properties) }),
            getFirstLinkpathDest: () => null
        }
    } as unknown as App;
}
