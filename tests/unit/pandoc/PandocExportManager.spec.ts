import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Modal } from 'obsidian';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import { FormatFiles } from '../../../src/pandoc/gui/obsidian/workspace/formatFiles';
import type { PandocExportProfile, PandocExportSettings } from '../../../src/pandoc/core/export/types';
import type { ObsidianPandocGuiDependencies } from '../../../src/pandoc/gui/obsidian/dependencies';
import { createApp, createDependencies, createDesktop, createRunResult, createSystem, recordRuns } from './guiFixture';

describe('PandocExportManager', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('exports a file with the variables of the vault', async () => {
        const { requests, runProcess } = recordRuns();
        const readText = jest.fn(async (_path: string) => '::: Theorem\ntext\n:::');
        const { manager, request } = createManager({}, { system: createSystem({ runProcess, readText }) });

        await expect(manager.exportFile(request)).resolves.toEqual({ ok: true, outputPath: '/exports/note.html' });
        expect(readText).toHaveBeenCalledWith('/vault/folder/note.md');
        expect(requests[0]).toMatchObject({
            executable: 'pandoc',
            cwd: '/vault/folder',
            args: expect.arrayContaining([
                '/vault/folder/note.md',
                '/exports/note.html',
                '/vault/.obsidian/plugins/pem/lua_filter/FencedDivExtendedSyntax.lua'
            ])
        });
    });

    it('converts previews in the same environment as exports', async () => {
        const { requests, runProcess } = recordRuns();
        const { manager, request } = createManager({ env: { TEXINPUTS: '${pluginDir}/tex:' } }, {
            system: createSystem({ runProcess }),
            platformEnvDefaults: { PATH: '/opt/homebrew/bin:${PATH}' },
            runtimeEnv: { HOME: '/home/test', PATH: '/usr/bin' }
        });

        await manager.exportFile(request);
        await manager.convertPreviewFile({
            inputPath: '/tmp/preview.odt',
            outputPath: '/tmp/preview.html',
            to: 'html'
        });

        expect(requests[1].env).toEqual({
            HOME: '/home/test',
            PATH: '/opt/homebrew/bin:/usr/bin',
            TEXINPUTS: '/vault/.obsidian/plugins/pem/tex:'
        });
        expect(requests[0].env).toEqual(requests[1].env);
    });

    it('looks for programs on Windows where the user says, who spells the search path as Windows does', async () => {
        const { requests, runProcess } = recordRuns();
        const findProgram = jest.fn(async (name: string, _searchPath?: string) => `C:\\tools\\${name}.exe`);
        const { manager, request } = createManager({ env: { Path: 'C:\\tools;${PATH}' } }, {
            system: createSystem({ runProcess, findProgram, platform: () => ({ os: 'windows' }) }),
            runtimeEnv: { Path: 'C:\\Windows' }
        });

        await manager.exportFile(request);

        expect(Object.entries(requests[0].env ?? {}).filter(([name]) => name.toUpperCase() === 'PATH'))
            .toEqual([['PATH', 'C:\\tools;C:\\Windows']]);
        expect(findProgram).toHaveBeenCalledWith('pandoc', 'C:\\tools;C:\\Windows');
    });

    it('uses the variables of the system in profiles only if the settings allow it', async () => {
        const { requests, runProcess } = recordRuns();
        const { manager, plugin, request } = createManager({}, {
            system: createSystem({ runProcess }),
            runtimeEnv: { PEM_DIR: '/env/resources' }
        });
        const profile = { ...request.profile, resourcePaths: ['${PEM_DIR}'] } as typeof request.profile;

        await manager.exportFile({ ...request, profile });
        // The settings may be replaced by a new object.
        plugin.settings = {
            pandocExport: { ...plugin.settings.pandocExport, suggestRuntimeEnvVariables: true }
        };
        await manager.exportFile({ ...request, profile });

        expect(requests[0].args).toContain('${PEM_DIR}');
        expect(requests[1].args).toContain('/env/resources');
    });

    it('lets the user cancel the drawing of the formulas of a web page', async () => {
        jest.spyOn(FormatFiles.prototype, 'plan').mockResolvedValue({ args: [], drawsMath: true });
        const drawMath = jest.spyOn(FormatFiles.prototype, 'drawMath').mockResolvedValue(undefined);
        const { manager, request } = createManager({}, {});
        const { signal } = new AbortController();

        await manager.exportFile(request, signal);

        expect(drawMath).toHaveBeenCalledWith('/exports/note.html', signal);
    });

    it('logs a failure after the export', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        const error = new Error('open failed');
        const { manager, request } = createManager({ afterExport: 'open' }, {
            desktop: createDesktop({ openOutput: () => Promise.reject(error) })
        });

        await expect(manager.exportFile(request)).resolves.toMatchObject({ ok: true });
        expect(warn).toHaveBeenCalledWith('Failed to open exported file.', error);
    });

    it('uses the installed Pandoc if the one of the settings is gone', async () => {
        const { requests, runProcess } = recordRuns();
        const { manager, request } = createManager({ pandocPath: '/old/pandoc' }, {
            system: createSystem({ runProcess, findProgram: async name => name === 'pandoc' ? '/usr/bin/pandoc' : undefined })
        });

        await expect(manager.exportFile(request)).resolves.toMatchObject({ ok: true });
        expect(requests[0].executable).toBe('/usr/bin/pandoc');
    });

    it('explains that Pandoc is missing, and exports when it is there', async () => {
        const { requests, runProcess } = recordRuns();
        let file: string | undefined;
        const { manager, request } = createManager({}, {
            system: createSystem({ runProcess, findProgram: async () => file })
        });

        const result = await manager.exportFile(request);
        expect(result).toMatchObject({ ok: false, problem: { id: 'pandoc-missing' } });
        expect(requests).toEqual([]);

        file = '/opt/homebrew/bin/pandoc';
        const run = await result.solve!('check-again');
        await expect(run!(new AbortController().signal)).resolves.toMatchObject({ ok: true });
        expect(requests[0].executable).toBe(file);
    });

    it('replaces the engine of the preset for one export', async () => {
        const { requests, runProcess } = recordRuns();
        const system = createSystem({
            runProcess: async run => (await runProcess(run), createRunResult(requests.length > 1 ? {} :
                { ok: false, stderr: "'xelatex' not found. Please select a different --pdf-engine" })),
            readText: async () => 'Text',
            findProgram: async name => name === 'xelatex' ? undefined : `/tex/${name}`
        });
        const { manager, plugin, request } = createManager({}, { system, runtimeEnv: { PATH: '/bin' } });
        const pdf = plugin.settings.pandocExport.profiles.find(({ id }) => id === 'pdf') as PandocExportProfile;
        const profile = { ...pdf, extraArgs: ['--pdf-engine', 'xelatex'] };

        const result = await manager.exportFile({ ...request, profile });
        expect(result.problem).toMatchObject({ id: 'engine-missing' });
        const run = await result.solve!('use-automatic');
        await run!(new AbortController().signal);

        expect(requests[1].args).toContain('--pdf-engine=/tex/pdflatex');
        expect(requests[1].args).not.toContain('xelatex');
        // LaTeX has to find its other programs.
        expect(requests[1].env?.PATH).toBe('/bin:/tex');
        expect(profile.extraArgs).toEqual(['--pdf-engine', 'xelatex']);
    });

    it('explains a folder which cannot be created', async () => {
        const system = createSystem({
            ensureParentDir: () => Promise.reject(new Error('EACCES: permission denied, mkdir'))
        });
        const { manager, request } = createManager({}, { system });

        await expect(manager.exportFile(request)).resolves.toMatchObject({ ok: false, problem: { id: 'file-locked' } });
    });
});

describe('citations of an export without the dialog', () => {
    afterEach(() => {
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    const NOTE = 'By [@rudin].';
    const GONE = { bibliography: '${vaultDir}/library.bib', style: '/home/gone.csl', styleFiles: ['/home/gone.csl'] };
    const signal = new AbortController().signal;

    async function exportNote(files: Record<string, string>, citations = GONE, chosenFile?: string) {
        const { requests, runProcess } = recordRuns();
        const ensureParentDir = jest.fn(async () => undefined);
        const system = createSystem({
            runProcess, ensureParentDir,
            exists: async path => path in files,
            readText: async path => path.endsWith('note.md') ? NOTE : files[path]
        });
        const setup = createManager({ citations }, { system, desktop: createDesktop({ chooseFile: async () => chosenFile }) });
        return { ...setup, ensureParentDir, requests, result: await setup.manager.exportFile(setup.request) };
    }

    const LIBRARY = { '/vault/library.bib': '@book{rudin, title={x}}' };
    const STYLE = '<style xmlns="http://purl.org/net/xbiblio/csl"><info><title>Found</title></info><citation/></style>';

    it('stops before anything is written, and goes on with the default', async () => {
        const { ensureParentDir, requests, result, plugin } = await exportNote(LIBRARY);
        expect(result).toMatchObject({ ok: false, problem: { id: 'style-missing' } });
        expect(requests).toEqual([]);
        expect(ensureParentDir).not.toHaveBeenCalled();

        const run = await result.solve!('use-default-style');
        expect(await run!(signal)).toMatchObject({ ok: true });
        expect(requests[0].args).toEqual(expect.arrayContaining(['--citeproc', 'csl=false', '/vault/library.bib']));
        expect(requests[0].args).not.toContain('--csl');
        expect(plugin.settings.pandocExport.citations).toEqual(GONE);
        expect(plugin.settings.pandocExport.profiles.every(({ type, ...profile }) =>
            type === 'custom' || !JSON.stringify(profile).includes('csl'))).toBe(true);
    });

    it('finds the file for this and the next exports', async () => {
        const files = { ...LIBRARY, '/home/found.csl': STYLE };
        const { requests, result, plugin } = await exportNote(files, GONE, '/home/found.csl');
        await (await result.solve!('find-style'))!(signal);
        expect(requests[0].args).toEqual(expect.arrayContaining(['--csl', '/home/found.csl']));
        expect(plugin.settings.pandocExport.citations).toMatchObject({
            style: '/home/found.csl', styleFiles: ['/home/found.csl']
        });
    });

    it('asks for another style in a list', async () => {
        const { requests, result } = await exportNote(LIBRARY);
        const modals: Modal[] = [];
        const open = Modal.prototype.open;
        jest.spyOn(Modal.prototype, 'open').mockImplementation(function (this: Modal) {
            open.call(this);
            modals.push(this);
        });
        const solving = result.solve!('choose-style');
        await new Promise(resolve => setTimeout(resolve, 0));
        Array.from(modals[0].contentEl.querySelectorAll<HTMLElement>('[role=option]'))
            .find(({ textContent }) => textContent?.startsWith('IEEE'))!.click();
        await (await solving)!(signal);
        expect(requests[0].args).toEqual(
            expect.arrayContaining(['--csl', '/vault/.obsidian/plugins/pem/csl/ieee.csl']));

        const cancelled = result.solve!('choose-style');
        await new Promise(resolve => setTimeout(resolve, 0));
        modals[1].close();
        await expect(cancelled).resolves.toBeUndefined();
    });

    it('finds the sources, or leaves the citations as they are', async () => {
        const citations = { ...GONE, style: '', styleFiles: [] };
        const files: Record<string, string> = {};
        const { requests, result, plugin } = await exportNote(files, citations, '/vault/new.bib');
        expect(result.problem).toMatchObject({ id: 'source-missing', actions: ['find-source', 'keep-citations'] });
        await (await result.solve!('keep-citations'))!(signal);
        expect(requests[0].args).not.toContain('--citeproc');

        files['/vault/new.bib'] = LIBRARY['/vault/library.bib'];
        await (await result.solve!('find-source'))!(signal);
        expect(requests[1].args).toEqual(expect.arrayContaining(['--bibliography', '/vault/new.bib']));
        expect(plugin.settings.pandocExport.citations.bibliography).toBe('${vaultDir}/new.bib');
    });
});

function createManager(
    settings: Partial<PandocExportSettings>,
    dependencies: Partial<ObsidianPandocGuiDependencies>
) {
    const plugin = {
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown', dir: '.obsidian/plugins/pem' } as never,
        settings: { pandocExport: normalizePandocExportSettings({ afterExport: 'message', ...settings }) },
        saveSettings: async () => undefined
    };

    return {
        plugin,
        manager: new PandocExportManager(plugin, createDependencies(dependencies)),
        request: {
            currentFile: { path: 'folder/note.md', name: 'note.md', basename: 'note' },
            outputFolder: '/exports',
            profile: plugin.settings.pandocExport.profiles.find(({ id }) => id === 'html')!
        }
    };
}
