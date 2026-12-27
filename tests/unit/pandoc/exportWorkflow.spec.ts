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
import type { CitationPlan } from '../../../src/pandoc/core/citations/citationPlan';
import type { PandocExportWorkflowConfig } from '../../../src/pandoc/core/export/exportWorkflow';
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
        const revealOutput = jest.fn(async (_path: string) => undefined);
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

        it('exports a stored copy of the old TextBundle preset into one bundle folder', async () => {
            const { run, settings } = await exportProfile({
                id: 'textbundle', name: 'TextBundle', type: 'pandoc', to: 'commonmark_x-attributes', extension: '.md',
                extraArgs: [
                    '-V', 'media_dir=${outputDir}/${outputFileName}.textbundle/assets',
                    '-o', '${outputDir}/${outputFileName}.textbundle/text.md'
                ]
            });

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
            { folder = '/vault', file = 'note', typedName, ...overrides }: WorkflowOverrides & {
                folder?: string;
                file?: string;
                typedName?: string;
            } = {}
        ) => {
            const { requests, runProcess } = recordRuns();
            const service = createWorkflow({ ...overrides, system: { runProcess, ...overrides.system } });
            const result = await service.exportFile({
                currentFile: { path: `${file}.md`, name: `${file}.md`, basename: file },
                outputFolder: folder,
                outputName: typedName,
                profile: { ...MARKDOWN, ...profile }
            });
            return { result, written: requests.map(({ args }) => splitOutputOption(args).outputPath) };
        };
        const refusal = { ok: false, error: expect.stringContaining('The export would replace “') };

        it.each(['markdown', 'markdown-hugo'])('are not replaced by the built-in preset for Markdown, stored as %s', async id => {
            const profile = { ...DEFAULT_EXPORT_PROFILES.find(item => item.id === 'markdown'), id } as PandocExportProfile;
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

        describe('for the citations of the note', () => {
            const BIBTEX = { to: 'bibtex', extension: '.bib', resourcePaths: ['/library:lists'] };

            it.each([
                ['thesis.bib', '/vault'],
                ['/vault/thesis.bib', '/vault'],
                [['other.bib', './thesis.bib'], '/vault'],
                // Pandoc also looks for them in the folders for images.
                ['thesis.bib', '/library'],
                ['thesis.bib', '/vault/lists']
            ])('are not replaced if a property names them: %j in %s', async (bibliography, folder) => {
                const note = { file: 'thesis', folder, metadata: { bibliography } };

                expect((await run(BIBTEX, note)).written).toEqual([`${folder}/thesis (export).bib`]);
                expect(await run(BIBTEX, { ...note, typedName: 'thesis' })).toEqual({ result: refusal, written: [] });
            });

            it('are not replaced if a property names their style', async () => {
                const { written } = await run({ to: 'xml', extension: '.csl' }, { file: 'apa', metadata: { csl: 'apa.csl' } });

                expect(written).toEqual(['/vault/apa (export).csl']);
            });

            it.each([
                [{ args: ['--citeproc', '--bibliography', '${vaultDir}/refs.json'] }],
                [{ sources: [{ path: '/vault/refs.json', name: 'refs.json', origin: 'note' as const }] }],
                [{ style: { value: 'refs.json', path: '/vault/refs.json', name: 'refs' } }]
            ])('are not replaced if the export adds them: %j', async plan => {
                const planCitations = async () => citationPlan(plan);
                const { written } = await run({ to: 'json', extension: '.json' }, { file: 'refs', planCitations });

                expect(written).toEqual(['/vault/refs (export).json']);
            });

            it.each([
                ['bibtex', '.bib'], ['biblatex', '.bib'], ['csljson', '.json'],
                // A note without citations has no plan for them either.
                ['json', '.json']
            ])('are not replaced if the settings name them, also by an export as %s which does not read them', async (to, extension) => {
                const citations = { bibliography: `\${vaultDir}/library${extension}`, style: '', styleFiles: [] };
                const note = { file: 'library', settings: createSettings({ citations, showOverwriteConfirmation: false }) };

                expect((await run({ to, extension }, note)).written).toEqual([`/vault/library (export)${extension}`]);
                expect(await run({ to, extension }, { ...note, typedName: 'library' })).toEqual({ result: refusal, written: [] });
            });
        });

        // The plugin does not read defaults files: Pandoc looks for them in its own folders, and they
        // name other defaults files. The question before a file is replaced is what protects these.
        it.todo('are not replaced if only a defaults file names them');

        it('are not replaced if the export adds them for the type of file', async () => {
            const planFormat = async () => ({ args: ['--reference-doc', '/vault/note.docx'], drawsMath: false });
            const { written } = await run({ to: 'docx', extension: '.docx' }, { planFormat });

            expect(written).toEqual(['/vault/note (export).docx']);
        });

        it('are looked for although the system cannot look at a value which is no path', async () => {
            const isSameFile = () => Promise.reject(new Error('ENAMETOOLONG: name too long'));
            const { result } = await run({ to: 'html', extension: '.html' }, { system: { isSameFile } });

            expect(result).toMatchObject({ ok: true });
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
            ['cat ${currentPath} > "${outputPath}"', '/vault/note (export).md'],
            ['x "note (export).md" ${outputPath}', '/vault/note (export 2).md']
        ])('are not replaced by the command %s', async (commandTemplate, outputPath) => {
            const runShell = jest.fn(async (_request: PandocShellRequest) => createRunResult());
            await createWorkflow({ system: { runShell } }).exportFile({
                ...createRequest({ ...CUSTOM_PROFILE, extension: '.md', commandTemplate } as ExportProfile),
                outputFolder: '/vault'
            });

            expect(runShell.mock.calls.map(([request]) => request.env?.outputPath)).toEqual([outputPath]);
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
        const runCommand = async (commandTemplate: string, file: string, os: 'linux' | 'windows' = 'linux') => {
            const runShell = jest.fn(async (_request: PandocShellRequest) => createRunResult());
            const service = createWorkflow({ system: { runShell, platform: () => ({ os }) }, metadata: { title: 'A "b"' } });
            const result = await service.exportFile({
                currentFile: { path: `${file}.md`, name: `${file}.md`, basename: file },
                outputFolder: '/exports',
                profile: { ...CUSTOM_PROFILE, commandTemplate } as ExportProfile
            });
            return { result, requests: runShell.mock.calls.map(([request]) => request) };
        };

        it('runs the command of a profile which allows it', async () => {
            const { result, requests } = await runCommand('echo ${outputPath}', 'note');

            expect(result).toMatchObject({ ok: true });
            expect(requests).toEqual([{
                command: 'echo ${outputPath}',
                cwd: '/vault',
                env: { outputPath: '/exports/note.txt', PATH: '/bin' }
            }]);
        });

        it.each([
            ['x"; touch pwned; "'],
            ['$(touch pwned)'],
            ['`touch pwned`'],
            ['Budget $2024']
        ])('gives the shell the name %s as a value, and not as a part of its command', async file => {
            const { requests } = await runCommand('my-script "${currentPath}" ${metadata} ${unknown} "${PATH}"', file);

            expect(requests).toEqual([{
                command: 'my-script "${currentPath}" ${metadata} ${unknown} "${PATH}"',
                cwd: '/vault',
                // The environment of Pandoc wins, so that the shell finds the same programs.
                env: { currentPath: `/vault/${file}.md`, metadata: '{"title":"A \\"b\\""}', PATH: '/bin' }
            }]);
        });

        it.each([
            ['my-script \'${currentPath}\' x', 'my-script \'\'"${currentPath}"\'\' x'],
            ['my-script \'a b\' "it\'s ${currentPath}" \'${outputPath}\'', 'my-script \'a b\' "it\'s ${currentPath}" \'\'"${outputPath}"\'\''],
            ['my-script \\\'${currentPath}', 'my-script \\\'${currentPath}']
        ])('gives a POSIX shell the value where %s has the variable in single quotes', async (commandTemplate, command) => {
            const { requests } = await runCommand(commandTemplate, 'note');

            // In single quotes, the shell would take the name of the variable as text.
            expect(requests[0].command).toBe(command);
        });

        it('writes the variables as the Command Prompt of Windows reads them', async () => {
            const { requests } = await runCommand('my-script "${currentPath}" ${unknown} > "${outputPath}"', 'R&D 100%');

            expect(requests[0].command).toBe('my-script "${currentPath}" ${unknown} > "${outputPath}"');
            const windows = await runCommand('my-script "${currentPath}" ${unknown} > "${outputPath}"', 'R&D 100%', 'windows');
            expect(windows.requests).toEqual([{
                command: 'my-script "%currentPath%" ${unknown} > "%outputPath%"',
                cwd: '/vault',
                env: { currentPath: '/vault/R&D 100%.md', outputPath: '/exports/R&D 100%.txt', PATH: '/bin' }
            }]);
        });

        it.each([
            ['my-script "${currentFileName}"', 'say "hi"', 'currentFileName', '"'],
            ['my-script "${metadata}"', 'note', 'metadata', '"'],
            ['my-script "${currentFileName}"', 'two\nlines', 'currentFileName', 'a line break'],
            ['my-script ${currentFileName}', 'R&D', 'currentFileName', '&'],
            ['my-script "a" ${currentFileName} "b"', 'a|b', 'currentFileName', '|'],
            ['my-script ^"${currentFileName}', 'a>b', 'currentFileName', '>'],
            ['if exist x (my-script ${currentFileName})', 'Report (v2)', 'currentFileName', '(']
        ])('refuses the command %s on Windows for the note %j', async (commandTemplate, file, name, character) => {
            const { result, requests } = await runCommand(commandTemplate, file, 'windows');

            expect(requests).toEqual([]);
            expect(result.ok).toBe(false);
            expect(result.error).toContain(`\${${name}}`);
            expect(result.error).toContain(character);
            await expect(runCommand(commandTemplate, file)).resolves.toMatchObject({ result: { ok: true } });
        });

        it('refuses a profile which does not allow it', async () => {
            const runShell = jest.fn(async () => createRunResult());
            const service = createWorkflow({ system: { runShell } });
            const request = createRequest({ ...CUSTOM_PROFILE, shell: undefined } as ExportProfile);

            await expect(service.exportFile(request)).resolves.toMatchObject({
                ok: false,
                error: 'Switch on “Allow this command to run” in the preset to run its command.'
            });
            expect(runShell).not.toHaveBeenCalled();
        });

        it('has no preview, as the command would write to the real file', async () => {
            const runShell = jest.fn(async () => createRunResult());
            const service = createWorkflow({ system: { runShell } });

            await expect(service.previewFile(createRequest(CUSTOM_PROFILE), '/tmp/preview.txt'))
                .resolves.toEqual({ ok: false, error: 'A preset which runs your own command has no preview.' });
            expect(runShell).not.toHaveBeenCalled();
        });
    });

    it.each([[true], [false]])('draws the formulas if the plan for the type of file says so: %s', async drawsMath => {
        const drawMath = jest.fn(async (_path: string, _signal?: AbortSignal) => undefined);
        // The plan knows which options the user has removed, and how they are spelled.
        const profile = { ...HTML_PROFILE, withoutArgs: ['--mathml'] } as ExportProfile;
        const service = createWorkflow({ drawMath, planFormat: async () => ({ args: [], drawsMath }) });

        await service.exportFile(createRequest(profile));

        expect(drawMath.mock.calls).toEqual(drawsMath ? [['/exports/note.html', undefined]] : []);
    });

    it('can be cancelled while it draws the formulas, and then says so', async () => {
        const cancellation = new AbortController();
        const drawMath = jest.fn(async (_path: string, _signal?: AbortSignal) => cancellation.abort());
        const saveSettings = jest.fn(async () => undefined);
        const service = createWorkflow({ drawMath, saveSettings, planFormat: async () => ({ args: [], drawsMath: true }) });

        const result = await service.exportFile(createRequest(), cancellation.signal);

        expect(drawMath).toHaveBeenCalledWith('/exports/note.html', cancellation.signal);
        expect(result).toEqual({ ok: false, outputPath: '/exports/note.html', error: 'Export cancelled.' });
        expect(saveSettings).not.toHaveBeenCalled();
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

        it('writes nothing else into the folders of the user', async () => {
            const { requests, runProcess } = recordRuns();
            const changes: string[] = [];
            const service = createWorkflow({
                system: {
                    runProcess,
                    remove: async path => void changes.push(`remove ${path}`),
                    ensureParentDir: async path => void changes.push(`folder for ${path}`)
                }
            });
            const extraArgs = [
                '--extract-media=${outputDir}/${outputFileName}-media', '--log=${outputDir}/log.json', '--metadata',
                'title=${outputFileName}', '--css', '${currentDir}/style.css'
            ];

            // The preset writes another file than the one which the variables are about.
            const profile = { ...HTML_PROFILE, extraArgs, outputPath: '${outputDir}/web/index.html' } as ExportProfile;
            await service.previewFile(createRequest(profile), '/tmp/p/preview-3.html');

            const args = requests[0].args.slice(requests[0].args.indexOf('/tmp/p/preview-3.html') + 1);
            expect(args.filter(arg => !arg.includes('lua_filter'))).toEqual([
                '--extract-media=/tmp/p/pandoc-preview-files/note-media', '--log=/tmp/p/pandoc-preview-files/log.json',
                '--metadata', 'title=note', '--css', '/vault/style.css'
            ]);
            // Each preview can copy all images of the note, so that only those of the last one stay.
            expect(changes.slice(0, 2)).toEqual(['remove /tmp/p/pandoc-preview-files', 'folder for /tmp/p/pandoc-preview-files/note.html']);
        });

        it('writes nothing else into the folders of the user with a built-in preset', async () => {
            const { requests, runProcess } = recordRuns();
            const service = createWorkflow({ system: { runProcess } });

            for (const profile of DEFAULT_EXPORT_PROFILES) {
                await service.previewFile({ ...createRequest(profile), outputFolder: '/vault/folder' }, '/tmp/p/preview.out');
            }

            const written = requests.flatMap(({ args }) => args).filter(arg => /^(-o|--output|--extract-media|--log)/.test(arg) || arg.includes('/vault/folder'));
            expect(written.filter(arg => arg !== '-o' && !arg.startsWith('--extract-media=/tmp/p/pandoc-preview-files/'))).toEqual([]);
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

interface WorkflowOverrides extends Pick<PandocExportWorkflowConfig, 'drawMath' | 'planCitations' | 'planFormat' | 'planPdf'> {
    settings?: PandocExportSettings;
    system?: Partial<PandocSystemPort>;
    desktop?: Partial<PandocDesktopPort>;
    saveSettings?: () => Promise<void>;
    onPostExportError?: (label: string, error: unknown) => void;
    /** The properties of the note. */
    metadata?: Record<string, unknown>;
}

function createWorkflow({ system, desktop, metadata, ...overrides }: WorkflowOverrides): PandocExportWorkflowService {
    return new PandocExportWorkflowService({
        settings: createSettings(),
        system: createSystem(system),
        desktop: createDesktop(desktop),
        createVariableContext: (currentFile, outputPath) => ({
            variables: buildExportVariables({
                vault: { adapter: { getBasePath: () => '/vault' } },
                metadataCache: { getCache: () => ({ frontmatter: metadata }) },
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

/** A plan for a note which cites one source. */
function citationPlan(overrides: Partial<CitationPlan>): CitationPlan {
    return {
        keys: ['smith'],
        isOn: true,
        isAutomatic: true,
        sources: [],
        missing: [],
        style: { value: 'pandoc', path: 'pandoc', name: 'Pandoc' },
        defaultStyle: 'pandoc',
        noteHas: { style: false, sources: false },
        language: 'en',
        args: [],
        addedText: '',
        ...overrides
    };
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
