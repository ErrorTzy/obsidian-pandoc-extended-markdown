import { describe, expect, it, jest } from '@jest/globals';

import {
    buildExportVariables,
    DEFAULT_EXPORT_PROFILES,
    normalizePandocExportSettings,
    PandocExportExecutionService,
    PandocExportWorkflowService
} from '../../../src/pandoc/core';
import type {
    ExportProfile,
    ExportVariables,
    PandocExportSettings,
    PandocRunRequest,
    PandocRunResult
} from '../../../src/pandoc/core';

function createVariables(outputPath: string): ExportVariables {
    return buildExportVariables({
        vault: { adapter: { getBasePath: () => '/vault' } },
        currentFile: { path: 'note.md' },
        outputPath,
        pluginDir: '/vault/.obsidian/plugins/pem'
    });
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

interface WorkflowOverrides {
    ensureDir?: (path: string) => Promise<void>;
    exists?: (path: string) => Promise<boolean>;
    runProcess?: (request: PandocRunRequest) => Promise<PandocRunResult>;
    confirmOverwrite?: (path: string) => Promise<string | undefined>;
    saveSettings?: () => Promise<void>;
    openOutput?: (path: string) => Promise<void>;
    revealOutput?: (path: string) => Promise<void>;
}

const HTML_PROFILE: ExportProfile = {
    id: 'html',
    name: 'HTML',
    type: 'pandoc',
    to: 'html',
    extension: '.html'
};

describe('PandocExportWorkflowService', () => {
    it('asks before it overwrites a file, and exports to the file which the user chooses', async () => {
        const requests: PandocRunRequest[] = [];
        const settings = createSettings();
        const service = createWorkflow(settings, {
            exists: async () => true,
            confirmOverwrite: async path => path.replace('.html', '-copy.html'),
            runProcess: async request => {
                requests.push(request);
                return createResult(request);
            }
        });

        const result = await service.exportFile({
            request: createRequest(),
            defaultOutputFolder: '/exports',
            createVariableContext: outputPath => ({ variables: createVariables(outputPath), env: { PATH: '/bin' } })
        });

        expect(result.ok).toBe(true);
        expect(result.outputPath).toBe('/exports/note-copy.html');
        expect(requests[0].args).toContain('/exports/note-copy.html');
        expect(settings.lastOutputFolder).toBe('/exports');
    });

    it('returns a cancelled result when overwrite confirmation declines', async () => {
        const runProcess = jest.fn(async request => createResult(request));
        const service = createWorkflow(createSettings(), {
            exists: async () => true,
            confirmOverwrite: async () => undefined,
            runProcess
        });

        const result = await service.exportFile({
            request: createRequest(),
            defaultOutputFolder: '/exports',
            createVariableContext: outputPath => ({ variables: createVariables(outputPath), env: {} })
        });

        expect(result).toMatchObject({
            ok: false,
            error: 'Export cancelled.'
        });
        expect(runProcess).not.toHaveBeenCalled();
    });

    it('persists last export settings and schedules post-export actions', async () => {
        const saved: Array<Partial<PandocExportSettings>> = [];
        const opened: string[] = [];
        const revealed: string[] = [];
        const settings = createSettings({
            openOutputFile: true,
            revealOutputFile: true,
            showOverwriteConfirmation: false
        });
        const service = createWorkflow(settings, {
            saveSettings: async () => {
                saved.push({ ...settings });
            },
            openOutput: async path => {
                opened.push(path);
            },
            revealOutput: async path => {
                revealed.push(path);
            }
        });

        const result = await service.exportFile({
            request: createRequest(),
            defaultOutputFolder: '/exports',
            createVariableContext: outputPath => ({ variables: createVariables(outputPath), env: {} })
        });

        expect(result.ok).toBe(true);
        expect(saved[0]).toMatchObject({
            lastExportProfileId: 'html',
            lastOutputFolder: '/exports'
        });
        expect(opened).toEqual(['/exports/note.html']);
        expect(revealed).toEqual(['/exports/note.html']);
    });

    describe('output path of the profile', () => {
        it('writes to the file chosen in the overwrite dialog', async () => {
            const { run, settings } = await exportWithOutput('${outputDir}/${currentFileName}${outputExtension}', {
                exists: async () => true,
                confirmOverwrite: async () => '/other/note-2.docx'
            });

            expect(run.outputPath).toBe('/other/note-2.docx');
            expect(run.pandocOutput).toEqual(['/other/note-2.docx']);
            expect(settings.lastOutputFolder).toBe('/other');
        });

        it('checks, creates and opens the file which the template names', async () => {
            const { run, settings } = await exportWithOutput('${outputDir}/build/${currentFileName}-final.docx', {
                exists: async path => path === '/exports/build/note-final.docx',
                confirmOverwrite: async path => path
            });

            expect(run.confirmed).toEqual(['/exports/build/note-final.docx']);
            expect(run.ensured).toEqual(['/exports/build/note-final.docx']);
            expect(run.pandocOutput).toEqual(['/exports/build/note-final.docx']);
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
            expect(run.pandocOutput).toEqual(['/vault/out/note.docx']);
        });

        it('exports the built-in TextBundle profile into one bundle folder', async () => {
            const textBundle = DEFAULT_EXPORT_PROFILES.find(profile => profile.id === 'textbundle')!;
            const { run, settings } = await exportProfile(textBundle);

            expect(run.outputPath).toBe('/exports/note.textbundle/text.md');
            expect(run.pandocOutput).toEqual(['/exports/note.textbundle/text.md']);
            expect(run.args).toContain('media_dir=/exports/note.textbundle/assets');
            expect(settings.lastOutputFolder).toBe('/exports');
        });
    });

    it('runs previews without persisting last export settings', async () => {
        const saveSettings = jest.fn(async () => undefined);
        const service = createWorkflow(createSettings(), { saveSettings });

        const result = await service.previewFile({
            request: createRequest(),
            defaultOutputFolder: '/exports',
            previewOutputPath: '/tmp/preview.html',
            createVariableContext: outputPath => ({ variables: createVariables(outputPath), env: {} })
        });

        expect(result).toMatchObject({
            ok: true,
            outputPath: '/tmp/preview.html'
        });
        expect(saveSettings).not.toHaveBeenCalled();
    });
});

function exportWithOutput(outputPath: string, overrides: WorkflowOverrides = {}) {
    return exportProfile({
        id: 'docx',
        name: 'DOCX',
        type: 'pandoc',
        to: 'docx',
        extension: '.docx',
        outputPath
    }, overrides);
}

async function exportProfile(profile: ExportProfile, overrides: WorkflowOverrides = {}) {
    const settings = createSettings();
    const run = {
        args: [] as string[],
        confirmed: [] as string[],
        ensured: [] as string[],
        outputPath: undefined as string | undefined,
        pandocOutput: [] as string[]
    };
    const service = createWorkflow(settings, {
        ...overrides,
        confirmOverwrite: async path => {
            run.confirmed.push(path);
            return overrides.confirmOverwrite?.(path);
        },
        ensureDir: async path => {
            run.ensured.push(path);
        },
        runProcess: async request => {
            run.args = request.args;
            run.pandocOutput = request.args.filter((_, index) => request.args[index - 1] === '-o');
            return createResult(request);
        }
    });
    const result = await service.exportFile({
        request: { ...createRequest(), profile },
        defaultOutputFolder: '/exports',
        createVariableContext: outputPath => ({ variables: createVariables(outputPath), env: {} })
    });
    run.outputPath = result.outputPath;

    return { run, settings };
}

function createSettings(overrides: Partial<PandocExportSettings> = {}): PandocExportSettings {
    return normalizePandocExportSettings({
        openOutputFile: false,
        profiles: [HTML_PROFILE],
        ...overrides
    });
}

function createRequest() {
    return {
        currentFilePath: 'note.md',
        currentFileName: 'note.md',
        currentFileBaseName: 'note',
        profile: HTML_PROFILE
    };
}

function createWorkflow(
    settings: PandocExportSettings,
    overrides: WorkflowOverrides = {}
): PandocExportWorkflowService {
    const execution = new PandocExportExecutionService({
        system: {
            exists: overrides.exists ?? (async () => false),
            ensureDir: overrides.ensureDir ?? (async () => undefined),
            runProcess: overrides.runProcess ?? (async request => createResult(request))
        }
    });

    return new PandocExportWorkflowService({
        settings,
        execution,
        system: {
            exists: overrides.exists ?? (async () => false)
        },
        user: {
            confirmOverwrite: overrides.confirmOverwrite,
            openOutput: overrides.openOutput,
            revealOutput: overrides.revealOutput
        },
        saveSettings: overrides.saveSettings
    });
}
