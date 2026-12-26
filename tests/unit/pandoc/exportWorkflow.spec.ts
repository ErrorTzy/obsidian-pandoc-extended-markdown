import { describe, expect, it, jest } from '@jest/globals';

import { splitOutputOption } from '../../../src/pandoc/core/args/outputOption';
import { PandocExportWorkflowService } from '../../../src/pandoc/core/export/exportWorkflow';
import { buildExportVariables } from '../../../src/pandoc/core/export/variables';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import type {
    ExportProfile,
    PandocExportProfile,
    PandocExportRequest,
    PandocExportSettings,
    PandocRunRequest
} from '../../../src/pandoc/core/export/types';
import type { PandocDesktopPort, PandocShellRequest, PandocSystemPort } from '../../../src/pandoc/core/ports';
import { createDesktop, createRunResult, createSystem, recordRuns } from './guiFixture';

const HTML_PROFILE: ExportProfile = {
    id: 'html',
    name: 'HTML',
    type: 'pandoc',
    to: 'html',
    extension: '.html'
};

const CUSTOM_PROFILE: ExportProfile = {
    id: 'custom',
    name: 'Custom',
    type: 'custom',
    extension: '.txt',
    commandTemplate: 'echo ${outputPath}',
    shell: true
};

describe('PandocExportWorkflowService', () => {
    it('runs Pandoc for a profile', async () => {
        const { requests, runProcess } = recordRuns();
        const service = createWorkflow({
            settings: createSettings({ pandocPath: '"/bin/pandoc"' }),
            system: { runProcess, readText: async () => '::: Theorem\n{::P1} [[text]]\n:::' }
        });

        const result = await service.exportFile(createRequest({
            ...HTML_PROFILE,
            standalone: true,
            extraArgs: ['--toc']
        } as ExportProfile));

        expect(result).toEqual({ ok: true, outputPath: '/exports/note.html' });
        expect(requests).toEqual([{
            executable: '/bin/pandoc',
            cwd: '/vault',
            env: { PATH: '/bin' },
            args: [
                '/vault/note.md',
                '-f',
                '/vault/.obsidian/plugins/pem/lua_filter/CustomLabelReader.lua+wikilinks_title_after_pipe',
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
        }]);
    });

    it('uses the bundled filters which the note needs, or all if it cannot be read', async () => {
        const { requests, runProcess } = recordRuns();
        const texts = [async () => 'text', () => Promise.reject(new Error('ENOENT'))];
        for (const readText of texts) {
            await createWorkflow({ system: { runProcess, readText } }).exportFile(createRequest());
        }

        const counts = requests.map(({ args }) => args.filter(arg => arg === '--lua-filter').length);
        expect(counts).toEqual([0, 2]);
    });

    it.each([
        [{ error: 'spawn pandoc ENOENT' }, 'spawn pandoc ENOENT'],
        [{ stderr: 'Unknown option --x.' }, 'Unknown option --x.'],
        [{}, 'Pandoc failed without a message.']
    ])('reports why Pandoc failed: %j', async (output, error) => {
        const settings = createSettings();
        const service = createWorkflow({
            settings,
            system: { runProcess: async () => createRunResult({ ok: false, ...output }) }
        });

        await expect(service.exportFile(createRequest())).resolves.toMatchObject({ ok: false, error });
        expect(settings.lastExportProfileId).toBeUndefined();
    });

    it('asks before it overwrites a file, and exports to the file which the user chooses', async () => {
        const { requests, runProcess } = recordRuns();
        const settings = createSettings();
        const service = createWorkflow({
            settings,
            system: { exists: async () => true, runProcess },
            desktop: { confirmOverwrite: async path => path.replace('.html', '-copy.html') }
        });

        const result = await service.exportFile(createRequest());

        expect(result).toEqual({ ok: true, outputPath: '/exports/note-copy.html' });
        expect(requests[0].args).toContain('/exports/note-copy.html');
        expect(settings.lastOutputFolder).toBe('/exports');
    });

    it('returns a cancelled result when overwrite confirmation declines', async () => {
        const { requests, runProcess } = recordRuns();
        const service = createWorkflow({
            system: { exists: async () => true, runProcess },
            desktop: { confirmOverwrite: async () => undefined }
        });

        await expect(service.exportFile(createRequest())).resolves.toEqual({
            ok: false,
            error: 'Export cancelled.'
        });
        expect(requests).toEqual([]);
    });

    it('does not count a cancelled export as one, although it may have written a part of the file', async () => {
        const cancellation = new AbortController();
        const openOutput = jest.fn(async () => undefined);
        const saveSettings = jest.fn(async () => undefined);
        const service = createWorkflow({
            settings: createSettings({ afterExport: 'open' }),
            saveSettings,
            desktop: { openOutput },
            system: {
                runProcess: async ({ signal }) => {
                    cancellation.abort();
                    return createRunResult({ ok: !signal?.aborted, error: 'Cancelled.' });
                }
            }
        });

        await expect(service.exportFile(createRequest(), cancellation.signal))
            .resolves.toMatchObject({ ok: false, error: 'Export cancelled.' });
        expect(openOutput).not.toHaveBeenCalled();
        expect(saveSettings).not.toHaveBeenCalled();
    });

    it.each([
        ['message', [], []],
        ['open', ['/exports/note.html'], []],
        ['folder', [], ['/exports/note.html']]
    ] as const)('persists last export settings, and does “%s” after the export', async (afterExport, open, reveal) => {
        const saved: Array<Partial<PandocExportSettings>> = [];
        const opened: string[] = [];
        const revealed: string[] = [];
        const settings = createSettings({ afterExport });
        const service = createWorkflow({
            settings,
            saveSettings: async () => {
                saved.push({ ...settings });
            },
            desktop: {
                openOutput: async path => {
                    opened.push(path);
                },
                revealOutput: async path => {
                    revealed.push(path);
                }
            }
        });

        await service.exportFile(createRequest());

        expect(saved).toEqual([expect.objectContaining({
            lastExportProfileId: 'html',
            lastProfileIds: { web: 'html' },
            lastOutputFolder: '/exports'
        })]);
        expect(opened).toEqual(open);
        expect(revealed).toEqual(reveal);
    });

    it('does what the preset wants after its export, whatever the settings say', async () => {
        const revealOutput = jest.fn(async () => undefined);
        const openOutput = jest.fn(async () => undefined);
        const service = createWorkflow({
            settings: createSettings({ afterExport: 'open' }),
            desktop: { openOutput, revealOutput }
        });

        await service.exportFile(createRequest({ ...HTML_PROFILE, afterExport: 'folder' }));

        expect(revealOutput).toHaveBeenCalledWith('/exports/note.html');
        expect(openOutput).not.toHaveBeenCalled();
    });

    it('keeps an export successful when the file cannot be opened', async () => {
        const error = new Error('open failed');
        const onPostExportError = jest.fn();
        const service = createWorkflow({
            settings: createSettings({ afterExport: 'open' }),
            desktop: { openOutput: () => Promise.reject(error) },
            onPostExportError
        });

        await expect(service.exportFile(createRequest())).resolves.toMatchObject({ ok: true });
        expect(onPostExportError).toHaveBeenCalledWith('open exported file', error);
    });

    it('does not wait until the file is open', async () => {
        const service = createWorkflow({
            settings: createSettings({ afterExport: 'open' }),
            desktop: { openOutput: () => new Promise(() => undefined) }
        });

        await expect(service.exportFile(createRequest())).resolves.toMatchObject({ ok: true });
    });

    describe('output path of the profile', () => {
        it('writes to the file chosen in the overwrite dialog', async () => {
            const { run, settings } = await exportWithOutput('${outputDir}/${currentFileName}${outputExtension}', {
                exists: true,
                chosenPath: '/other/note-2.docx'
            });

            expect(run.outputPath).toBe('/other/note-2.docx');
            expect(run.pandocOutput).toBe('/other/note-2.docx');
            expect(settings.lastOutputFolder).toBe('/other');
        });

        it('checks, creates and opens the file which the template names', async () => {
            const { run, settings } = await exportWithOutput('${outputDir}/build/${currentFileName}-final.docx', {
                exists: true
            });

            expect(run.confirmed).toEqual(['/exports/build/note-final.docx']);
            expect(run.ensured).toEqual(['/exports/build/note-final.docx']);
            expect(run.pandocOutput).toBe('/exports/build/note-final.docx');
            expect(run.outputPath).toBe('/exports/build/note-final.docx');
            // `build` comes from the template, which adds it again next time.
            expect(settings.lastOutputFolder).toBe('/exports');
        });

        it('remembers a folder which the template names itself', async () => {
            const { settings } = await exportWithOutput('/vault/out/${currentFileName}.docx');

            expect(settings.lastOutputFolder).toBe('/vault/out');
        });

        it('resolves a relative output path like Pandoc, from the folder of the note', async () => {
            const { run } = await exportWithOutput('out/note.docx');

            expect(run.ensured).toEqual(['/vault/out/note.docx']);
            expect(run.pandocOutput).toBe('/vault/out/note.docx');
        });

        it('exports the built-in TextBundle profile into one bundle folder', async () => {
            const textBundle = DEFAULT_EXPORT_PROFILES.find(profile => profile.id === 'textbundle')!;
            const { run, settings } = await exportProfile(textBundle);

            expect(run.outputPath).toBe('/exports/note.textbundle/text.md');
            expect(run.pandocOutput).toBe('/exports/note.textbundle/text.md');
            expect(run.args).toContain('media_dir=/exports/note.textbundle/assets');
            expect(settings.lastOutputFolder).toBe('/exports');
        });
    });

    describe('files which the command reads', () => {
        const MARKDOWN = { id: 'md', name: 'Markdown', type: 'pandoc', to: 'commonmark', extension: '.md' } as const;
        const run = async (
            profile: Partial<PandocExportProfile> = {},
            { folder = '/vault', file = 'note', ...overrides }: WorkflowOverrides & { folder?: string; file?: string } = {}
        ) => {
            const { requests, runProcess } = recordRuns();
            const service = createWorkflow({ ...overrides, system: { runProcess, ...overrides.system } });
            const result = await service.exportFile({
                currentFile: { path: `${file}.md`, name: `${file}.md`, basename: file },
                outputFolder: folder,
                profile: { ...MARKDOWN, ...profile }
            });
            return { result, written: requests.map(({ args }) => splitOutputOption(args).outputPath) };
        };
        const refusal = { ok: false, error: expect.stringContaining('The export would replace “') };

        it.each(['markdown', 'markdown-hugo'])('are not replaced by the built-in preset %s', async id => {
            const profile = DEFAULT_EXPORT_PROFILES.find(item => item.id === id) as PandocExportProfile;
            for (const showOverwriteConfirmation of [true, false]) {
                const { written } = await run(profile, {
                    settings: createSettings({ showOverwriteConfirmation }),
                    system: { exists: async () => true }
                });
                expect(written).toEqual(['/vault/note (export).md']);
            }
        });

        it.each([
            ['note (export)', {}, '/vault/note (export 2).md'],
            ['note (export 2)', {}, '/vault/note (export).md'],
            ['note', { extraArgs: ['note (export).md'] }, '/vault/note (export 2).md'],
            ['note', { inputPath: 'other.md' }, '/vault/note (export).md'],
            ['note', { outputPath: '${outputDir}/${outputFileName}-x.md' }, '/vault/note-x.md'],
            ['refs', { to: 'biblatex', extension: '.bib', extraArgs: ['--bibliography=refs.bib'] }, '/vault/refs (export).bib'],
            ['refs', { to: 'biblatex', extension: '.bib', extraArgs: ['-M', 'bibliography=refs.bib'] }, '/vault/refs (export).bib'],
            ['note', { extraArgs: ['--defaults=d.yaml'] }, '/vault/note (export).md']
        ])('get another name for the output: %s %j', async (file, profile, path) => {
            expect((await run(profile, { file })).written).toEqual([path]);
        });

        it.each([
            ['${currentPath}'],
            ['note.md'],
            ['./sub/../note.md'],
            ['${currentDir}/${currentFileName}.md']
        ])('are not replaced by the option -o %s', async outputPath => {
            expect(await run({ outputPath })).toEqual({ result: refusal, written: [] });
        });

        it('are not replaced by a log', async () => {
            expect(await run({ extraArgs: ['--log=note.md'] })).toEqual({ result: refusal, written: [] });
        });

        it('are not replaced when the user chooses one', async () => {
            for (const chosenPath of ['/vault/note.md', '/vault/other.md']) {
                expect(await run({ to: 'html', extension: '.html', extraArgs: ['other.md'] }, {
                    system: { exists: async () => true },
                    desktop: { confirmOverwrite: async () => chosenPath }
                })).toEqual({ result: refusal, written: [] });
            }
        });

        it('are compared without case where the system does so', async () => {
            for (const os of ['windows', 'mac'] as const) {
                const { written } = await run({ outputPath: 'NOTE.md' }, { system: { platform: () => ({ os }) } });
                expect(written).toEqual([]);
            }
            expect((await run({ outputPath: 'NOTE.md' })).written).toEqual(['/vault/NOTE.md']);
        });

        it('are also found through links', async () => {
            const isSameFile = async (a: string, b: string) =>
                a.replace('/link/', '/vault/') === b.replace('/link/', '/vault/');

            expect((await run({}, { folder: '/link', system: { isSameFile } })).written)
                .toEqual(['/link/note (export).md']);
            expect((await run({ outputPath: '/link/note.md' }, { system: { isSameFile } })).written).toEqual([]);
        });

        it.each([
            ['cat ${currentPath} > "${outputPath}"', 'cat /vault/note.md > "/vault/note (export).md"'],
            ['x "note (export).md" ${outputPath}', 'x "note (export).md" /vault/note (export 2).md']
        ])('are not replaced by the command %s', async (commandTemplate, command) => {
            const runShell = jest.fn(async (_request: PandocShellRequest) => createRunResult());
            await createWorkflow({ system: { runShell } }).exportFile({
                ...createRequest({ ...CUSTOM_PROFILE, extension: '.md', commandTemplate } as ExportProfile),
                outputFolder: '/vault'
            });

            expect(runShell.mock.calls.map(([request]) => request.command)).toEqual([command]);
        });

        it('are not replaced when the user chooses one for a command', async () => {
            const runShell = jest.fn(async () => createRunResult());
            const service = createWorkflow({
                system: { runShell, exists: async () => true },
                desktop: { confirmOverwrite: async () => '/vault/note.md' }
            });

            await expect(service.exportFile(createRequest(CUSTOM_PROFILE))).resolves.toMatchObject(refusal);
            expect(runShell).not.toHaveBeenCalled();
        });
    });

    describe('custom shell profiles', () => {
        it('runs the command of a profile which allows it', async () => {
            const runShell = jest.fn(async (_request: PandocShellRequest) => createRunResult());
            const service = createWorkflow({ system: { runShell } });

            await expect(service.exportFile(createRequest(CUSTOM_PROFILE))).resolves.toMatchObject({ ok: true });
            expect(runShell).toHaveBeenCalledWith({
                command: 'echo /exports/note.txt',
                cwd: '/vault',
                env: { PATH: '/bin' }
            });
        });

        it('refuses a profile which does not allow it', async () => {
            const runShell = jest.fn(async () => createRunResult());
            const service = createWorkflow({ system: { runShell } });
            const request = createRequest({ ...CUSTOM_PROFILE, shell: undefined } as ExportProfile);

            await expect(service.exportFile(request)).resolves.toMatchObject({
                ok: false,
                error: 'The shell command of this preset is not enabled.'
            });
            expect(runShell).not.toHaveBeenCalled();
        });

        it('has no preview, as the command would write to the real file', async () => {
            const runShell = jest.fn(async () => createRunResult());
            const service = createWorkflow({ system: { runShell } });

            await expect(service.previewFile(createRequest(CUSTOM_PROFILE), '/tmp/preview.txt'))
                .resolves.toEqual({ ok: false, error: 'Presets with a shell command have no preview.' });
            expect(runShell).not.toHaveBeenCalled();
        });
    });

    describe('previews', () => {
        it('writes only to the preview file, and does not remember the export', async () => {
            const { requests, runProcess } = recordRuns();
            const saveSettings = jest.fn(async () => undefined);
            const settings = createSettings();
            const service = createWorkflow({ settings, saveSettings, system: { runProcess } });
            const profile = { ...HTML_PROFILE, extraArgs: ['--output=real.html'] } as ExportProfile;

            await expect(service.previewFile(createRequest(profile), '/tmp/preview.html'))
                .resolves.toEqual({ ok: true, outputPath: '/tmp/preview.html' });
            expect(requests[0].args).not.toContain('--output=real.html');
            expect(splitOutputOption(requests[0].args).outputPath).toBe('/tmp/preview.html');
            expect(saveSettings).not.toHaveBeenCalled();
            expect(settings.lastExportProfileId).toBeUndefined();
            expect(settings.lastOutputFolder).toBeUndefined();
        });

        it('converts a preview file to a format which can be shown', async () => {
            const { requests, runProcess } = recordRuns();
            const service = createWorkflow({ system: { runProcess } });

            await service.convertPreviewFile({
                inputPath: '/tmp/preview.odt',
                outputPath: '/tmp/preview.html',
                to: 'html',
                extraArgs: ['--standalone', '--embed-resources']
            }, { PATH: '/bin' });

            expect(requests).toEqual([{
                executable: 'pandoc',
                env: { PATH: '/bin' },
                args: [
                    '/tmp/preview.odt',
                    '-t',
                    'html',
                    '-o',
                    '/tmp/preview.html',
                    '--standalone',
                    '--embed-resources'
                ]
            }]);
        });
    });
});

interface WorkflowOverrides {
    settings?: PandocExportSettings;
    system?: Partial<PandocSystemPort>;
    desktop?: Partial<PandocDesktopPort>;
    saveSettings?: () => Promise<void>;
    onPostExportError?: (label: string, error: unknown) => void;
}

function createWorkflow({ system, desktop, ...overrides }: WorkflowOverrides): PandocExportWorkflowService {
    return new PandocExportWorkflowService({
        settings: createSettings(),
        system: createSystem(system),
        desktop: createDesktop(desktop),
        createVariableContext: (currentFile, outputPath) => ({
            variables: buildExportVariables({
                vault: { adapter: { getBasePath: () => '/vault' } },
                currentFile,
                outputPath,
                pluginDir: '/vault/.obsidian/plugins/pem'
            }),
            env: { PATH: '/bin' }
        }),
        saveSettings: async () => undefined,
        onPostExportError: (_label, error) => {
            throw error;
        },
        ...overrides
    });
}

function createSettings(overrides: Partial<PandocExportSettings> = {}): PandocExportSettings {
    return normalizePandocExportSettings({ afterExport: 'message', profiles: [HTML_PROFILE], ...overrides });
}

function createRequest(profile: ExportProfile = HTML_PROFILE): PandocExportRequest {
    return {
        currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
        outputFolder: '/exports',
        profile
    };
}

interface OutputCase {
    exists?: boolean;
    /** What the user chooses in the overwrite dialog, if it is another file. */
    chosenPath?: string;
}

function exportWithOutput(outputPath: string, outputCase?: OutputCase) {
    return exportProfile({
        id: 'docx',
        name: 'DOCX',
        type: 'pandoc',
        to: 'docx',
        extension: '.docx',
        outputPath
    }, outputCase);
}

async function exportProfile(profile: ExportProfile, { exists = false, chosenPath }: OutputCase = {}) {
    const requests: PandocRunRequest[] = [];
    const confirmed: string[] = [];
    const ensured: string[] = [];
    const settings = createSettings();
    const service = createWorkflow({
        settings,
        system: {
            exists: async () => exists,
            ensureParentDir: async path => {
                ensured.push(path);
            },
            runProcess: async request => {
                requests.push(request);
                return createRunResult();
            }
        },
        desktop: {
            confirmOverwrite: async path => {
                confirmed.push(path);
                return chosenPath ?? path;
            }
        }
    });
    const { outputPath } = await service.exportFile(createRequest(profile));
    const { args } = requests[0];

    return {
        run: { args, confirmed, ensured, outputPath, pandocOutput: splitOutputOption(args).outputPath },
        settings
    };
}
