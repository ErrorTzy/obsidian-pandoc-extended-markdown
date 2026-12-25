/**
 * @jest-environment node
 */
import { execFileSync } from 'child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import type { App, PluginManifest } from 'obsidian';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';

const luaFilters = resolve(__dirname, '../../../lua_filter');
const pluginDir = '.obsidian/plugins/pandoc-extended-markdown';
const fixtures = resolve(__dirname, 'fixtures/export-conversion');

// Pandoc remains optional for development.
const itWithPandoc = hasPandoc() ? it : it.skip;

describe('Pandoc export conversion', () => {
    itWithPandoc('writes the extended syntax of a note as HTML', async () => {
        const vaultDir = mkdtempSync(join(tmpdir(), 'pandoc export '));
        try {
            copyFileSync(join(fixtures, 'extended-syntax.md'), join(vaultDir, 'note.md'));
            cpSync(luaFilters, join(vaultDir, pluginDir, 'lua_filter'), { recursive: true });
            const manager = new PandocExportManager({
                app: createApp(vaultDir),
                manifest: { id: 'pandoc-extended-markdown', dir: pluginDir } as PluginManifest,
                settings: { pandocExport: normalizePandocExportSettings({ enabled: true, openOutputFile: false }) },
                saveSettings: async () => undefined
            }, createPandocDependencies());

            const result = await manager.exportFile({
                currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
                outputFolder: join(vaultDir, 'out'),
                profile: createHtmlProfile()
            });

            expect(result).toMatchObject({ ok: true, outputPath: join(vaultDir, 'out/note.html') });
            expect(readFileSync(join(vaultDir, 'out/note.html'), 'utf8'))
                .toBe(readFileSync(join(fixtures, 'extended-syntax.html'), 'utf8'));
        } finally {
            rmSync(vaultDir, { recursive: true, force: true });
        }
    });
});

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}

function createApp(vaultDir: string): App {
    return {
        vault: {
            configDir: '.obsidian',
            adapter: {
                getBasePath: () => vaultDir,
                getFullPath: (path: string) => join(vaultDir, path)
            },
            config: { attachmentFolderPath: '/' }
        },
        metadataCache: {
            getCache: () => null,
            getFirstLinkpathDest: () => null
        }
    } as unknown as App;
}

function createHtmlProfile(): ExportProfile {
    return {
        id: 'html-fragment',
        name: 'HTML fragment',
        type: 'pandoc',
        from: 'markdown+fancy_lists+definition_lists+fenced_divs+superscript+subscript+wikilinks_title_after_pipe',
        to: 'html',
        extension: '.html',
        standalone: false,
        resourcePaths: ['${currentDir}', '${vaultDir}']
    };
}
