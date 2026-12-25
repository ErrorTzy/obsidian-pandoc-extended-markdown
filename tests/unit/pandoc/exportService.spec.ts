import { describe, expect, it } from '@jest/globals';

import { splitOutputOption } from '../../../src/pandoc/core/args/outputOption';
import {
    PandocExportExecutionService,
    PandocExportSystemPort
} from '../../../src/pandoc/core';
import type {
    ExportVariables,
    PandocRunRequest,
    PandocRunResult
} from '../../../src/pandoc';

function createVariables(overrides: Partial<ExportVariables> = {}): ExportVariables {
    return {
        vaultDir: '/vault',
        pluginDir: '/vault/.obsidian/plugins/pem',
        luaFilterDir: '/vault/.obsidian/plugins/pem/lua_filter',
        currentPath: '/vault/note.md',
        currentDir: '/vault',
        currentFileName: 'note',
        currentFileFullName: 'note.md',
        outputPath: '/exports/note.html',
        outputDir: '/exports',
        outputFileName: 'note',
        outputFileFullName: 'note.html',
        outputExtension: '.html',
        attachmentFolderPath: '/vault/assets',
        embedDirs: '/vault/assets',
        fromFormat: 'markdown',
        ...overrides
    };
}

function createResult(request: PandocRunRequest): PandocRunResult {
    return {
        executable: request.executable,
        args: [...request.args],
        cwd: request.cwd,
        exitCode: 0,
        signal: null,
        stdout: '',
        stderr: '',
        timedOut: false,
        durationMs: 1,
        ok: true
    };
}

describe('PandocExportExecutionService', () => {
    it('automatically applies bundled syntax without configured filters', async () => {
        const requests: PandocRunRequest[] = [];
        const service = new PandocExportExecutionService({
            system: createSystemPort({
                runProcess: async request => {
                    requests.push(request);
                    return createResult(request);
                }
            })
        });
        const request = {
            profile: {
                id: 'saved', name: 'Saved', type: 'pandoc' as const, extension: '.html', to: 'html'
            }, variables: createVariables(), outputPath: '/exports/note.html'
        };
        await service.runPandocProfile(request);
        expect(requests[0].args[2]).toBe('/vault/.obsidian/plugins/pem/lua_filter/CustomLabelReader.lua');
        expect(requests[0].args).toContain('--preserve-tabs');
        expect(requests[0].args).toEqual(expect.arrayContaining([
            '/vault/.obsidian/plugins/pem/lua_filter/FencedDivExtendedSyntax.lua',
            '/vault/.obsidian/plugins/pem/lua_filter/CustomLabelList.lua'
        ]));
    });

    it('runs pandoc profiles through the process port', async () => {
        const requests: PandocRunRequest[] = [];
        const service = new PandocExportExecutionService({
            pandocPath: '"/bin/pandoc"',
            system: createSystemPort({
                runProcess: async request => {
                    requests.push(request);
                    return createResult(request);
                }
            })
        });

        const result = await service.runPandocProfile({
            profile: {
                id: 'html',
                name: 'HTML',
                type: 'pandoc',
                extension: '.html',
                to: 'html',
                standalone: true,
                extraArgs: ['--toc']
            },
            variables: createVariables(),
            outputPath: '/exports/note.html',
            env: { PATH: '/bin' }
        });

        expect(result.ok).toBe(true);
        expect(requests[0]).toMatchObject({
            executable: '/bin/pandoc',
            cwd: '/vault',
            env: { PATH: '/bin' },
            args: [
                '/vault/note.md',
                '-f',
                '/vault/.obsidian/plugins/pem/lua_filter/CustomLabelReader.lua',
                '-t',
                'html',
                '--preserve-tabs',
                '-o',
                '/exports/note.html',
                '--standalone',
                '--lua-filter',
                '/vault/.obsidian/plugins/pem/lua_filter/FencedDivExtendedSyntax.lua',
                '--lua-filter',
                '/vault/.obsidian/plugins/pem/lua_filter/CustomLabelList.lua',
                '--toc'
            ]
        });
    });

    it('writes to the requested file instead of the one in the profile', async () => {
        const requests: PandocRunRequest[] = [];
        const service = new PandocExportExecutionService({
            system: createSystemPort({
                runProcess: async request => {
                    requests.push(request);
                    return createResult(request);
                }
            })
        });

        await service.runPandocProfile({
            profile: {
                id: 'html',
                name: 'HTML',
                type: 'pandoc',
                extension: '.html',
                to: 'html',
                extraArgs: ['--output=real.html']
            },
            variables: createVariables(),
            outputPath: '/tmp/preview.html'
        });

        expect(requests[0].args).not.toContain('--output=real.html');
        expect(splitOutputOption(requests[0].args).outputPath).toBe('/tmp/preview.html');
    });

    it('adds extra args when converting preview files', async () => {
        const requests: PandocRunRequest[] = [];
        const service = new PandocExportExecutionService({
            system: createSystemPort({
                runProcess: async request => {
                    requests.push(request);
                    return createResult(request);
                }
            })
        });

        await service.convertPreviewFile({
            inputPath: '/tmp/preview.odt',
            outputPath: '/tmp/preview.html',
            to: 'html',
            extraArgs: ['--standalone', '--embed-resources']
        });

        expect(requests[0].args).toEqual([
            '/tmp/preview.odt',
            '-t',
            'html',
            '-o',
            '/tmp/preview.html',
            '--standalone',
            '--embed-resources'
        ]);
    });

    it('runs opted-in custom profiles through the shell port', async () => {
        const shellRequests: Array<{ command: string; cwd?: string }> = [];
        const service = new PandocExportExecutionService({
            system: createSystemPort({
                runShell: async request => {
                    shellRequests.push({ command: request.command, cwd: request.cwd });
                    return {
                        executable: request.command,
                        args: [],
                        cwd: request.cwd,
                        exitCode: 0,
                        signal: null,
                        stdout: '',
                        stderr: '',
                        timedOut: false,
                        durationMs: 1,
                        ok: true
                    };
                }
            })
        });

        const result = await service.runCustomProfile({
            profile: {
                id: 'custom',
                name: 'Custom',
                type: 'custom',
                extension: '.txt',
                commandTemplate: 'echo ${outputPath}',
                shell: true
            },
            variables: createVariables()
        });

        expect(result.ok).toBe(true);
        expect(shellRequests).toEqual([{ command: 'echo /exports/note.html', cwd: '/vault' }]);
    });

    it('blocks custom profiles without shell opt-in', async () => {
        const service = new PandocExportExecutionService({
            system: createSystemPort()
        });

        const result = await service.runCustomProfile({
            profile: {
                id: 'custom',
                name: 'Custom',
                type: 'custom',
                extension: '.txt',
                commandTemplate: 'echo ${outputPath}'
            },
            variables: createVariables()
        });

        expect(result.ok).toBe(false);
        expect(result.error).toContain('Custom shell profile');
    });
});

function createSystemPort(
    overrides: Partial<PandocExportSystemPort> = {}
): PandocExportSystemPort {
    return {
        ensureDir: async () => undefined,
        runProcess: async request => createResult(request),
        ...overrides
    };
}
