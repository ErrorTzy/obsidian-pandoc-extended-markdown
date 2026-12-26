import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import type { PandocExportSettings } from '../../../src/pandoc/core/export/types';
import type { ObsidianPandocGuiDependencies } from '../../../src/pandoc/gui/obsidian/dependencies';
import { createApp, createDependencies, createDesktop, createSystem, recordRuns } from './guiFixture';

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
