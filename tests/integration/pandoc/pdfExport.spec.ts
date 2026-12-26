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
        const result = await exportNote(CHINESE, { pdfFonts: { 'zh-Hans': 'Noto Sans CJK SC' } });

        expect(result).toEqual({ ok: true, outputPath: join(dir, 'note.pdf') });
        for (const text of ['中文标题', '第一章', '重点', '代码']) expect(readPdf()).toContain(text);
        expect(pdfFonts()).toContain('NotoSansCJK');
        expect(pdfFonts()).not.toContain('NotoSerifCJK');
    }, LONG);

    itWithLatex('have Chinese text without XeLaTeX', async () => {
        const result = await exportNote(CHINESE, { env: { PATH: createPath('pandoc', 'pdflatex', 'lualatex') } });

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
            pdfFonts: { 'zh-Hans': 'Noto Serif CJK SC' }
        });

        expect(result.ok).toBe(true);
        expect(pdfFonts()).toContain('NotoSansCJK');
    }, LONG);

    itWithLatex('are explained if the engine of the preset cannot make them', async () => {
        const settings = normalizePandocExportSettings();
        const profiles = settings.profiles.map(profile =>
            profile.id === 'pdf' && profile.type === 'pandoc' ? { ...profile, extraArgs: ['--pdf-engine=pdflatex'] } : profile);
        const result = await exportNote(CHINESE, { profiles, presetsVersion: settings.presetsVersion });

        expect(result.ok).toBe(false);
        expect(result.problem).toMatchObject({ id: 'characters-missing', actions: ['use-automatic', 'copy-details'] });
        expect(result.problem?.details).toContain('\n');

        const retry = await result.solve!('use-automatic');
        await expect(retry!(new AbortController().signal)).resolves.toMatchObject({ ok: true });
        expect(readPdf()).toContain('第一章');
    }, LONG);

    itWithLatex('need LaTeX', async () => {
        const result = await exportNote('Text\n', { env: { PATH: createPath('pandoc') } });

        expect(result).toMatchObject({ ok: false, problem: { id: 'latex-missing' } });
    }, LONG);

    async function exportNote(text: string, settings: Partial<PandocExportSettings> = {}): Promise<PandocExportResult> {
        writeFileSync(join(dir, 'note.md'), text);
        const pandocExport = normalizePandocExportSettings({ enabled: true, openOutputFile: false, ...settings });
        const manager = new PandocExportManager({
            app: createApp(dir, text),
            manifest: { id: 'pem', dir: PLUGIN_DIR } as PluginManifest,
            settings: { pandocExport },
            saveSettings: async () => undefined
        }, createPandocDependencies());

        return manager.exportFile({
            currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
            outputFolder: dir,
            profile: pandocExport.profiles.find(({ id }) => id === 'pdf')!
        });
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
    const properties = Array.from(text.matchAll(/^(\w+): (.+)$/gm), ([, key, value]) => [key, value]);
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
