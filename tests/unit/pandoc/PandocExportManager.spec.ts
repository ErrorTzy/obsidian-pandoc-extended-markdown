import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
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

    it('logs a failure after the export', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        const error = new Error('open failed');
        const { manager, request } = createManager({ openOutputFile: true }, {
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

function createManager(
    settings: Partial<PandocExportSettings>,
    dependencies: Partial<ObsidianPandocGuiDependencies>
) {
    const plugin = {
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown', dir: '.obsidian/plugins/pem' } as never,
        settings: { pandocExport: normalizePandocExportSettings({ openOutputFile: false, ...settings }) },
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
