/**
 * @jest-environment node
 */
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    symlinkSync,
    utimesSync,
    writeFileSync
} from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { copyPluginFiles, createRealManager } from './managerFixture';
import { itUnless, itWithPandoc } from './tools';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';

const fixtures = resolve(__dirname, 'fixtures/export-conversion');

/** A picture of one point. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// The Command Prompt of Windows reads other commands.
const itWithPosixShell = itUnless(process.platform === 'win32' ? ['a POSIX shell'] : []);

describe('Pandoc export conversion', () => {
    itWithPandoc('writes the extended syntax of a note as HTML', async () => {
        const vaultDir = mkdtempSync(join(tmpdir(), 'pandoc export '));
        try {
            copyFileSync(join(fixtures, 'extended-syntax.md'), join(vaultDir, 'note.md'));
            copyPluginFiles(vaultDir, 'lua_filter');

            const result = await createRealManager(vaultDir).exportFile({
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

    itWithPandoc.each([
        ['its folder', { folder: '.' }, 'note (export).md'],
        ['a link to its folder', { folder: 'link' }, 'link/note (export).md'],
        ['the file which the preset names', { folder: '.', outputPath: 'note-link.md' }, undefined],
        ['the file which a defaults file names', { folder: 'out', extraArgs: ['--defaults=d.yaml'] }, 'out/note.md']
    ])('never writes to the note: %s', async (_name, { folder, ...profile }, output) => {
        const vaultDir = mkdtempSync(join(tmpdir(), 'pandoc export '));
        try {
            const text = '---\ntitle: Kept\n---\n\nText with a [[link]] and #tag\n';
            writeFileSync(join(vaultDir, 'note.md'), text);
            writeFileSync(join(vaultDir, 'd.yaml'), 'output-file: note.md\n');
            symlinkSync(vaultDir, join(vaultDir, 'link'));
            symlinkSync(join(vaultDir, 'note.md'), join(vaultDir, 'note-link.md'));
            copyPluginFiles(vaultDir, 'lua_filter');

            const result = await createRealManager(vaultDir).exportFile({
                currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
                outputFolder: join(vaultDir, folder),
                profile: { id: 'md', name: 'Markdown', type: 'pandoc', to: 'commonmark', extension: '.md', ...profile }
            });

            expect(readFileSync(join(vaultDir, 'note.md'), 'utf8')).toBe(text);
            expect(result.ok).toBe(output !== undefined);
            if (output) expect(existsSync(join(vaultDir, output))).toBe(true);
        } finally {
            rmSync(vaultDir, { recursive: true, force: true });
        }
    });

    itWithPandoc('leaves the images of the note as they are, in a preview and in an export as LaTeX', async () => {
        const vaultDir = mkdtempSync(join(tmpdir(), 'pandoc export '));
        const previewDir = mkdtempSync(join(tmpdir(), 'pandoc preview '));
        try {
            const images = ['img/found.png', 'notes/local.png'];
            mkdirSync(join(vaultDir, 'notes'));
            mkdirSync(join(vaultDir, 'img'));
            writeFileSync(join(vaultDir, 'notes/note.md'), '![found](img/found.png)\n\n![local](local.png)\n');
            for (const image of images) {
                writeFileSync(join(vaultDir, image), Buffer.from(PNG, 'base64'));
                utimesSync(join(vaultDir, image), 1000, 1000);
            }
            copyPluginFiles(vaultDir, 'lua_filter');
            const listNotes = () => readdirSync(join(vaultDir, 'notes'), { recursive: true }).map(String).sort();
            const request = {
                currentFile: { path: 'notes/note.md', name: 'note.md', basename: 'note' },
                outputFolder: join(vaultDir, 'notes'),
                profile: normalizePandocExportSettings().profiles.find(({ id }) => id === 'latex')!
            };

            const preview = await createRealManager(vaultDir).previewFile(request, join(previewDir, 'preview.tex'));
            expect(preview).toMatchObject({ ok: true });
            expect(listNotes()).toEqual(['local.png', 'note.md']);

            expect(await createRealManager(vaultDir).exportFile(request)).toMatchObject({ ok: true });
            expect(listNotes()).toEqual([
                'local.png', 'note-media', 'note-media/img', 'note-media/img/found.png', 'note-media/local.png', 'note.md', 'note.tex'
            ]);
            expect(images.map(image => statSync(join(vaultDir, image)).mtimeMs)).toEqual([1_000_000, 1_000_000]);
            expect(readFileSync(join(vaultDir, 'notes/note.tex'), 'utf8')).toContain('note-media/local.png');
        } finally {
            rmSync(vaultDir, { recursive: true, force: true });
            rmSync(previewDir, { recursive: true, force: true });
        }
    });

    itWithPosixShell.each([
        ['x"; touch pwned; "', 'printf "%s" "${currentFileName}" > "${outputPath}"'],
        ['$(touch pwned)', 'printf "%s" "${currentFileName}" > "${outputPath}"'],
        ['`touch pwned`', 'printf "%s" "${currentFileName}" > "${outputPath}"'],
        ['Budget $2024 & "more"', 'printf "%s" "${currentFileName}" > "${outputPath}"'],
        ['it\'s; touch pwned; \'', 'printf \'%s\' \'${currentFileName}\' > \'${outputPath}\'']
    ])('gives the command of a preset the name of the note %s as it is', async (name, commandTemplate) => {
        const vaultDir = mkdtempSync(join(tmpdir(), 'pandoc export '));
        try {
            writeFileSync(join(vaultDir, `${name}.md`), 'Text\n');

            const result = await createRealManager(vaultDir).exportFile({
                currentFile: { path: `${name}.md`, name: `${name}.md`, basename: name },
                outputFolder: vaultDir,
                profile: {
                    id: 'own', name: 'Own', type: 'custom', shell: true, extension: '.txt',
                    commandTemplate
                }
            });

            expect(result).toMatchObject({ ok: true });
            expect(readFileSync(join(vaultDir, `${name}.txt`), 'utf8')).toBe(name);
            expect(readdirSync(vaultDir).sort()).toEqual([`${name}.md`, `${name}.txt`].sort());
        } finally {
            rmSync(vaultDir, { recursive: true, force: true });
        }
    });
});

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
