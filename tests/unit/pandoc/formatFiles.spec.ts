import { describe, expect, it, jest } from '@jest/globals';

import { FormatFiles } from '../../../src/pandoc/gui/obsidian/workspace/formatFiles';
import { createRunResult, createSystem } from './guiFixture';
import { VARIABLES } from './draftFixture';
import type { ExportProfile, PandocRunRequest } from '../../../src/pandoc/core/export/types';
import type { PandocSystemPort } from '../../../src/pandoc/core/ports';

const CALL = { pandocPath: 'pandoc', env: {} };

jest.mock('../../../src/pandoc/gui/obsidian/workspace/obsidianMath', () => ({
    drawMathLikeObsidian: async (html: string) => html.replace('$x$', '<mjx-container>x</mjx-container>')
}));

describe('the files which a type of file needs', () => {
    function create(version: string, overrides: Partial<PandocSystemPort> = {}) {
        const runProcess = jest.fn(async (_request: PandocRunRequest) => createRunResult({
            stdout: `pandoc ${version}\nFeatures: +lua\nUser data directory: /home/me/.local/share/pandoc\n`
        }));
        const system = createSystem({ runProcess, ...overrides });
        return { files: new FormatFiles(system), runProcess, system };
    }

    const plan = (files: FormatFiles, to: string, source: string, profile: Partial<ExportProfile> = {}) => files.plan({
        profile: { id: 'x', name: 'X', type: 'pandoc', extension: '.x', to, ...profile } as ExportProfile,
        variables: VARIABLES,
        source
    }, CALL);

    it('names MathML as the installed Pandoc wants it, which it asks once', async () => {
        const old = create('3.10.2');
        expect(await plan(old.files, 'html', '$x$')).toEqual({ args: ['--mathml'], drawsMath: true });
        expect(await plan(old.files, 'html', '$y$')).toEqual({ args: ['--mathml'], drawsMath: true });
        expect(old.runProcess).toHaveBeenCalledTimes(1);

        const current = create('3.14');
        expect(await plan(current.files, 'html', '$x$')).toEqual({ args: ['--math-method=mathml'], drawsMath: true });
    });

    it('does not ask Pandoc for notes and types of files which need nothing', async () => {
        const { files, runProcess } = create('3.14');
        expect(await plan(files, 'html', 'text')).toBeUndefined();
        expect(await plan(files, 'html', '$x$', { extraArgs: ['--mathjax'] })).toBeUndefined();
        expect(await plan(files, 'latex', '$x$')).toBeUndefined();
        expect(runProcess).not.toHaveBeenCalled();
    });

    it('uses the Word file with lines until the user has a file of their own', async () => {
        const made = '/plugin/word/tables-pandoc-3.14.docx';
        const existing = new Set([made]);
        const { files, runProcess } = create('3.14', { exists: async path => existing.has(path) });
        const lines = { args: ['--reference-doc', '${pluginDir}/word/tables-pandoc-3.14.docx'], drawsMath: false };

        expect(await plan(files, 'docx', 'text')).toEqual(lines);
        expect(await plan(files, 'docx+styles', 'text')).toEqual(lines);
        expect(runProcess).toHaveBeenCalledTimes(1);

        existing.add('/home/me/.local/share/pandoc/reference.docx');
        expect(await plan(files, 'docx', 'text')).toBeUndefined();
        expect(runProcess).toHaveBeenCalledTimes(1);
    });

    it('writes the page with drawn formulas beside the file first, so that a failure leaves the file', async () => {
        const page = '<p>$x$</p>';
        const calls: string[] = [];
        const record = (name: string, fails = false) => async (...paths: unknown[]) => {
            calls.push([name, ...paths.filter(path => typeof path === 'string' && path.startsWith('/'))].join(' '));
            if (fails) throw new Error('The disk is full.');
        };
        const copy = '/out/note.html.pem-formulas.tmp';
        const system = { readText: async () => page, writeFile: record('write'), renameFile: record('rename'), remove: record('remove') };

        await create('3.14', system).files.drawMath('/out/note.html');
        expect(calls).toEqual([`write ${copy}`, `rename ${copy} /out/note.html`]);

        calls.length = 0;
        await expect(create('3.14', { ...system, writeFile: record('write', true) }).files.drawMath('/out/note.html'))
            .rejects.toThrow('The disk is full.');
        expect(calls).toEqual([`write ${copy}`, `remove ${copy}`]);

        calls.length = 0;
        await create('3.14', { ...system, readText: async () => '<p>text</p>' }).files.drawMath('/out/note.html');
        expect(calls).toEqual([]);
    });
});
