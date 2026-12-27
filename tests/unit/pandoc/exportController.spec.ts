import { describe, expect, it, jest } from '@jest/globals';

import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { PandocExportController } from '../../../src/pandoc/core/export/exportController';
import { buildExportVariables } from '../../../src/pandoc/core/export/variables';
import * as noteSyntax from '../../../src/pandoc/core/formats/noteSyntax';
import { buildTemplateVariableContext } from '../../../src/pandoc/core/templates/templateVariables';
import type { PandocExportControllerConfig } from '../../../src/pandoc/core/export/exportController';
import type { PdfPlan } from '../../../src/pandoc/core/pdf/pdfPlan';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';
import type { PandocPreviewRequest, PandocPreviewResult } from '../../../src/pandoc/core/preview/previewWorkflow';
import { BUNDLED_CATALOG } from './catalogFixture';

const FILE = { path: 'note.md', name: 'note.md', basename: 'note' };

const PROFILES: ExportProfile[] = [{
    id: 'html',
    name: 'HTML',
    type: 'pandoc',
    extension: '.html',
    to: 'html',
    outputPath: '${outputPath}'
}, {
    id: 'docx',
    name: 'DOCX',
    type: 'pandoc',
    extension: '.docx',
    to: 'docx',
    outputPath: '${outputDir}/custom-${currentFileName}.docx'
}, {
    id: 'custom',
    name: 'Custom',
    type: 'custom',
    extension: '.txt',
    commandTemplate: 'echo ${outputPath}'
}];

describe('PandocExportController', () => {
    it('starts with the preset which was used last, or the first one', () => {
        expect(createController({ initialProfileId: 'docx' }).request().profile.id).toBe('docx');
        expect(createController({ initialProfileId: 'missing' }).request().profile.id).toBe('html');
        expect(createController().request().profile.id).toBe('html');
    });

    it('asks for a file with the extension of the selected preset', () => {
        const controller = createController();
        expect(controller.templateContext().variables.outputPath).toBe('/exports/note.html');

        controller.presets.select('docx');

        expect(controller.templateContext().variables.outputPath).toBe('/exports/note.docx');
        expect(controller.request()).toMatchObject({ currentFile: FILE, outputFolder: '/exports' });
    });

    it('shows the command and the problems of the selected preset', () => {
        const controller = createController();
        expect(controller.commandLine()).toContain('-t html');
        expect(controller.commandLine()).toContain('-o /exports/note.html');
        expect(controller.validationIssues()).toEqual([]);

        addError(controller);

        expect(controller.validationIssues()).toEqual([expect.objectContaining({ severity: 'error' })]);
    });

    it.each([[''], ['${outputDir}/']])('leaves the output file out of the command while it has no name: "%s"', value => {
        const controller = createController({
            profiles: DEFAULT_EXPORT_PROFILES,
            initialProfileId: 'docx',
            outputFolder: '/vault'
        });
        const row = controller.presets.selectedDraft().optionRows.find(({ key }) => key === '-o')!;
        row.value = value;

        expect(controller.commandLine()).not.toContain('-o');
        expect(controller.validationIssues()).toEqual([{ severity: 'error', message: 'Choose where to save the file.' }]);
    });

    describe('output next to a note which it would replace', () => {
        const select = (outputPath?: string) => createController({
            outputFolder: '/vault',
            profiles: [{ id: 'md', name: 'Markdown', type: 'pandoc', extension: '.md', to: 'commonmark', outputPath }]
        });

        it.each([[undefined], ['${outputDir}/${currentFileName}${outputExtension}']])('has another name for -o %s', outputPath => {
            const controller = select(outputPath);

            expect(controller.commandLine()).toContain('-o \'/vault/note (export).md\'');
            expect(controller.templateContext().variables.outputFileName).toBe('note (export)');
            expect(controller.presets.selectedDraft().optionRows.find(({ key }) => key === '-o')?.value)
                .toBe('${outputDir}/${outputFileName}${outputExtension}');
            expect(controller.validationIssues()).toEqual([]);
        });

        it('has another name too if the export adds a file with this name', async () => {
            const planFormat = async () => ({ args: ['--reference-doc', '/vault/note.docx'], drawsMath: false });
            const controller = createController({
                outputFolder: '/vault',
                profiles: [{ id: 'docx', name: 'Word', type: 'pandoc', extension: '.docx', to: 'docx' }],
                planFormat
            });
            expect(controller.target().name).toBe('note');

            await controller.updatePlans();

            expect(controller.target().name).toBe('note (export)');
            expect(controller.commandLine()).toContain('-o \'/vault/note (export).docx\'');
            controller.setOutputName('note');
            expect(controller.targetProblem()).toContain('would replace “note.docx”');
        });

        it('has another name too for the list of sources of the settings, which an export as such a list does not read', () => {
            const controller = createController({
                outputFolder: '/vault',
                profiles: [{ id: 'bib', name: 'BibTeX', type: 'pandoc', extension: '.bib', to: 'bibtex' }],
                keptFiles: ['${vaultDir}/note.bib']
            });

            expect(controller.target().name).toBe('note (export)');
            controller.setOutputName('note');
            expect(controller.targetProblem()).toContain('would replace “note.bib”');
        });

        it('is a problem if the preset names the note itself', () => {
            expect(select('${currentPath}').validationIssues()).toEqual([{
                severity: 'error',
                message: 'The export would replace “note.md”, which it reads. Choose another name for the output file.'
            }]);
        });
    });

    describe('for one change of the dialog', () => {
        const draw = (controller: PandocExportController) => [
            controller.target(), controller.targetProblem(), controller.commandLine(), controller.validationIssues(),
            controller.templateContext()
        ];
        const createCounted = (outputFolder: string) => {
            const paths: string[] = [];
            const createTemplateContext = (outputPath: string) => {
                paths.push(outputPath);
                return buildTemplateVariableContext(buildExportVariables({
                    vault: { adapter: { getBasePath: () => '/vault' } },
                    metadataCache: { getCache: () => ({ frontmatter: { title: `Read ${paths.length} times` } }) },
                    currentFile: FILE,
                    outputPath,
                    pluginDir: '/vault/.obsidian/plugins/pem'
                }));
            };
            const controller = createController({
                createTemplateContext, outputFolder, source: 'A [[link]]',
                profiles: [{ id: 'md', name: 'Markdown', type: 'pandoc', extension: '.md', to: 'commonmark' }]
            });
            return { controller, paths };
        };

        it('asks once for the variables of a file, and reads the note once', () => {
            const detect = jest.spyOn(noteSyntax, 'detectNoteFormat');
            const { controller, paths } = createCounted('/vault');

            draw(controller);
            draw(controller);

            expect(paths).toEqual(['/vault/note.md', '/vault/note (export).md']);
            expect(detect).toHaveBeenCalledTimes(1);
            expect(controller.templateContext().variables.fromFormat).toBe('markdown+wikilinks_title_after_pipe');
            detect.mockRestore();
        });

        it('asks again for the next change, as the properties of the note can be others then', async () => {
            const { controller, paths } = createCounted('/exports');

            draw(controller);
            expect(controller.templateContext().variables.metadata).toEqual({ title: 'Read 1 times' });
            await Promise.resolve();
            controller.setOutputFolder('/other');
            draw(controller);
            await Promise.resolve();
            draw(controller);

            expect(paths).toEqual(['/exports/note.md', '/other/note.md', '/other/note.md']);
            expect(controller.templateContext().variables.metadata).toEqual({ title: 'Read 3 times' });
        });

        it('reads the note for each format which it is written to', () => {
            const pdf: ExportProfile = { id: 'pdf', name: 'PDF', type: 'pandoc', extension: '.pdf', to: 'pdf' };
            const controller = createController({ source: 'A ==重要== mark', profiles: [PROFILES[0], pdf] });

            expect(controller.templateContext().variables.fromFormat).toBe('markdown+mark');
            controller.selectPreset('pdf');
            // LaTeX cannot highlight such text.
            expect(controller.templateContext().variables.fromFormat).toBe('markdown');
            controller.presets.selectedDraft().optionRows.find(({ key }) => key === '-t')!.value = 'html5';
            expect(controller.templateContext().variables.fromFormat).toBe('markdown+mark');
        });
    });

    describe('file types', () => {
        const createWithAll = (config: Partial<PandocExportControllerConfig> = {}) =>
            createController({ profiles: DEFAULT_EXPORT_PROFILES, initialProfileId: 'docx', ...config });

        it('have the preset which was used last, else the built-in one', () => {
            const mine = { ...DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'pdf')!, id: 'mine', name: 'Mine' };
            const profiles = [mine, ...DEFAULT_EXPORT_PROFILES];
            const controller = createWithAll({ profiles, lastProfileIds: { web: 'gone' } });
            expect(controller.fileType().id).toBe('word');

            controller.selectType('pdf');
            expect(controller.presets.selectedDraft().id).toBe('pdf');
            expect(controller.presetsOfType('pdf').map(({ id }) => id)).toEqual(['mine', 'pdf']);
            controller.selectPreset('mine');
            controller.selectType('web');
            expect(controller.presets.selectedDraft().id).toBe('html');
            controller.selectType('pdf');
            expect(controller.presets.selectedDraft().id).toBe('mine');
        });

        it('open the kind of slides which was used last', () => {
            const controller = createWithAll({ lastProfileIds: { slides: 'web-slides' } });
            controller.selectSlides();
            expect(controller.fileType().id).toBe('web-slides');

            controller.selectType('pdf-slides');
            controller.selectType('word');
            controller.selectSlides();
            expect(controller.fileType().id).toBe('pdf-slides');
        });

        it('use a deleted built-in preset without bringing it back', () => {
            const profiles = DEFAULT_EXPORT_PROFILES.filter(({ id }) => id === 'docx');
            const controller = createWithAll({ profiles });
            controller.selectType('pdf');

            expect(controller.request().profile).toMatchObject({ id: 'pdf', to: 'pdf' });
            expect(controller.presets.unsavedNames()).toEqual([]);
            expect(controller.presets.savedProfiles().map(({ id }) => id)).toEqual(['docx']);
            expect(controller.otherTypes()).toEqual([]);
        });

        it('list those without a tile, also of formats which only the user has', () => {
            const profiles: ExportProfile[] = [
                ...DEFAULT_EXPORT_PROFILES.filter(({ id }) => ['odt', 'html'].includes(id)),
                { id: 'adoc', name: 'AsciiDoc', type: 'pandoc', to: 'asciidoc', extension: '.adoc' },
                PROFILES[2]
            ];

            expect(createWithAll({ profiles }).otherTypes().map(({ id, name }) => [id, name])).toEqual([
                ['odt', 'LibreOffice'],
                ['format-asciidoc', 'asciidoc'],
                ['custom', 'Your command']
            ]);
        });
    });

    describe('the name and the folder of the file', () => {
        it('only change for this export', () => {
            const controller = createController({ profiles: DEFAULT_EXPORT_PROFILES, initialProfileId: 'docx' });
            expect(controller.target()).toEqual({ name: 'note', extension: '.docx', folder: '/exports' });

            controller.setOutputName('Report.docx');
            controller.setOutputFolder('/papers');

            expect(controller.target()).toEqual({ name: 'Report', extension: '.docx', folder: '/papers' });
            expect(controller.commandLine()).toContain('-o /papers/Report.docx');
            expect(controller.presets.unsavedNames()).toEqual([]);
            controller.selectType('pdf');
            expect(controller.target()).toEqual({ name: 'Report', extension: '.pdf', folder: '/papers' });
            controller.resetTarget();
            expect(controller.target().name).toBe('note');
        });

        it('keep the export from starting if there cannot be such a file', async () => {
            const runExport = jest.fn(async () => ({ ok: true }));
            const controller = createController({
                profiles: DEFAULT_EXPORT_PROFILES, initialProfileId: 'markdown', outputFolder: '/vault', runExport
            });
            expect(controller.target().name).toBe('note (export)');

            for (const [name, problem] of [['', 'Type a name'], ['note', 'would replace “note.md”']]) {
                controller.setOutputName(name);
                expect(controller.targetProblem()).toContain(problem);
                await expect(controller.export()).resolves.toMatchObject({ ok: false });
            }
            expect(runExport).not.toHaveBeenCalled();
            controller.setOutputName('a/b');
            expect(controller.target()).toEqual({ name: 'a/b', extension: '.md', folder: '/vault' });
            controller.setOutputName('other');
            expect(controller.targetProblem()).toBeUndefined();
        });
    });

    describe('PDF files', () => {
        const PDF: ExportProfile = {
            id: 'pdf', name: 'PDF', type: 'pandoc', extension: '.pdf', to: 'pdf', extraArgs: ['--pdf-engine=pdflatex', '--toc']
        };

        it('show the engine and the fonts which the export will use', async () => {
            const planPdf = async () => ({ args: ['--pdf-engine=xelatex'], fonts: [] });
            const controller = createController({ profiles: [{ ...PDF, extraArgs: [] }], planPdf });
            expect(controller.commandLine()).not.toContain('--pdf-engine');

            await expect(controller.updatePlans()).resolves.toBe(true);

            expect(controller.commandLine()).toContain('--pdf-engine=xelatex');
            expect(controller.pdfPlan()?.fonts).toEqual([]);
        });

        it('ignore a plan for an older command', async () => {
            const finish: Array<(plan: PdfPlan) => void> = [];
            const planPdf = () => new Promise<PdfPlan>(resolve => finish.push(resolve));
            const controller = createController({ profiles: [PDF], planPdf });
            const updates = [controller.updatePlans(), controller.updatePlans()];
            finish[1]({ args: ['new'], fonts: [] });
            finish[0]({ args: ['old'], fonts: [] });

            await expect(Promise.all(updates)).resolves.toEqual([false, true]);
            expect(controller.pdfPlan()?.args).toEqual(['new']);
        });

        it('get the automatic engine in the dialog, which exports again', async () => {
            const { events, config } = recordEvents();
            const onPresetChange = jest.fn();
            const onSolvedExport = jest.fn();
            const requests: ExportProfile[] = [];
            const problem = { id: 'latex-failed' as const, title: 'Failed', explanation: '', actions: [] };
            const controller = createController({
                ...config, onPresetChange, onSolvedExport, profiles: [PDF],
                runExport: async ({ profile }) => {
                    requests.push(profile);
                    return requests.length === 1 ? { ok: false, problem } : { ok: true, outputPath: '/exports/note.pdf' };
                }
            });

            const { solve } = await controller.export();
            expect(events).toContain('problem: Failed');
            const run = await solve!('use-automatic');
            await expect(run!(new AbortController().signal)).resolves.toMatchObject({ ok: true });

            expect(requests.map(profile => 'extraArgs' in profile && profile.extraArgs)).toEqual([PDF.extraArgs, ['--toc']]);
            expect(onPresetChange).toHaveBeenCalledTimes(1);
            expect(onSolvedExport).toHaveBeenCalledTimes(1);
        });

        it('are not exported again if the problem stays', async () => {
            const problem = { id: 'pandoc-missing' as const, title: '', explanation: '', actions: [] };
            const solveProblem = jest.fn(async (_action: string) => false);
            const controller = createController({ runExport: async () => ({ ok: false, problem }), solveProblem });
            const { solve } = await controller.export();

            await expect(solve!('locate-pandoc')).resolves.toBeUndefined();
            expect(solveProblem).toHaveBeenCalledWith('locate-pandoc');
        });
    });

    describe('preview', () => {
        it('shows the output format in a file with the extension of the real one', async () => {
            const { controller, renderPreview } = createPreviewController('${outputDir}/${currentFileName}.pdf');

            await expect(controller.refreshPreview()).resolves.toEqual({ status: 'ready' });
            expect(renderPreview).toHaveBeenCalledWith(expect.objectContaining({ to: 'html', extension: '.pdf' }));
        });

        it('uses the engine which the user has chosen after a warning', async () => {
            const { controller } = createPreviewController();
            const engines = () => controller.presets.selectedDraft().optionRows
                .filter(({ key }) => key === '--pdf-engine').map(({ value }) => value);

            await expect(controller.solveProblem('use-xelatex')).resolves.toBe(true);
            expect(engines()).toEqual(['xelatex']);
            await controller.solveProblem('use-lualatex');
            expect(engines()).toEqual(['lualatex']);
            await controller.solveProblem('use-automatic');
            expect(engines()).toEqual([]);
        });

        it('does not repeat a warning about characters which the plan has', async () => {
            const warning = { id: 'characters-missing' as const, title: 'of the plan', explanation: '', actions: [] };
            let details = 'Missing character: There is no ✓ (U+2713) in font X';
            const controller = createController({
                renderPreview: async () => ({ status: 'ready', problem: { ...warning, title: 'of LaTeX', details } }),
                planPdf: async () => ({
                    args: [],
                    fonts: [{ script: 'symbols', characters: [0x2713], missing: [0x2713], sample: '✓' }],
                    warning
                })
            });

            await expect(controller.refreshPreview()).resolves.toMatchObject({ problem: { title: 'of LaTeX' } });
            await controller.updatePlans();
            expect((await controller.refreshPreview()).problem).toBeUndefined();

            details += '\nMissing character: There is no a in font X';
            expect((await controller.refreshPreview()).problem).toBeDefined();
        });

        it('is blocked while the command has errors', async () => {
            const { controller, renderPreview } = createPreviewController();
            addError(controller);

            await expect(controller.refreshPreview()).resolves.toEqual({
                status: 'blocked',
                error: 'To see a preview:\n• Give the preset a name.'
            });
            expect(renderPreview).not.toHaveBeenCalled();
        });

        it('does not exist for custom commands', async () => {
            const { controller, renderPreview } = createPreviewController();
            controller.presets.select('custom');

            await expect(controller.refreshPreview()).resolves.toEqual({
                status: 'unavailable',
                error: 'A preset which runs your own command has no preview.'
            });
            expect(renderPreview).not.toHaveBeenCalled();
        });
    });

    describe('export', () => {
        it('stops the preview, and tells the user about progress and success', async () => {
            const { events, config } = recordEvents();

            await expect(createController(config).export())
                .resolves.toEqual({ ok: true, outputPath: '/exports/note.html' });
            expect(events).toEqual([
                'stop preview',
                'progress: Exporting with Pandoc…',
                'export',
                'success: Exported /exports/note.html',
                'progress closed'
            ]);
        });

        it('shows why an export failed', async () => {
            const { events, config } = recordEvents();
            const runExport = async () => ({ ok: false, error: 'Unknown option --x.' });

            await expect(createController({ ...config, runExport }).export()).resolves.toMatchObject({ ok: false });
            expect(events.slice(2)).toEqual(['error: Unknown option --x.', 'progress closed']);
        });

        it.each([
            ['the message', (_: PandocExportController, cancel: () => void) => cancel()],
            ['the dialog', (controller: PandocExportController) => controller.cancelExport()]
        ])('can be cancelled in %s', async (_name, cancelIn) => {
            const { events, config } = recordEvents();
            let cancel: () => void = () => undefined;
            const controller = createController({
                ...config,
                notices: {
                    ...config.notices!,
                    showProgress: (_message, onCancel) => {
                        cancel = onCancel;
                        return () => events.push('progress closed');
                    }
                },
                runExport: (_request, signal) => new Promise(resolve => {
                    signal.addEventListener('abort', () => resolve({ ok: false, error: 'Export cancelled.' }));
                })
            });

            const run = controller.export();
            await Promise.resolve();
            await Promise.resolve();
            cancelIn(controller, cancel);

            await expect(run).resolves.toMatchObject({ ok: false });
            expect(events).toEqual(['stop preview', 'error: Export cancelled.', 'progress closed']);
        });

        it('starts once while it runs, so that no two of them write the same file', async () => {
            const finish: Array<() => void> = [];
            const runExport = jest.fn(() => new Promise<{ ok: boolean }>(resolve => finish.push(() => resolve({ ok: true }))));
            const controller = createController({ runExport });

            const runs = [controller.export(), controller.export()];
            await new Promise(resolve => setTimeout(resolve, 0));
            const later = controller.export();
            finish.forEach(end => end());

            await expect(Promise.all([...runs, later])).resolves.toEqual([{ ok: true }, { ok: true }, { ok: true }]);
            expect(runExport).toHaveBeenCalledTimes(1);
            void controller.export();
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(runExport).toHaveBeenCalledTimes(2);
        });

        it('can be cancelled in the dialog after it was started again for a solved problem', async () => {
            const problem = { id: 'latex-failed' as const, title: 'Failed', explanation: '', actions: [] };
            const signals: AbortSignal[] = [];
            const controller = createController({
                profiles: [{ id: 'pdf', name: 'PDF', type: 'pandoc', extension: '.pdf', to: 'pdf' }],
                runExport: (_request, signal) => {
                    signals.push(signal);
                    return signals.length === 1 ?
                        Promise.resolve({ ok: false, problem }) :
                        new Promise(resolve => signal.addEventListener('abort', () => resolve({ ok: false })));
                }
            });

            const { solve } = await controller.export();
            const again = (await solve!('use-xelatex'))!(new AbortController().signal);
            await Promise.resolve();
            // A second export would write the same file.
            void controller.export();
            await new Promise(resolve => setTimeout(resolve, 0));
            controller.cancelExport();

            await expect(again).resolves.toEqual({ ok: false });
            expect(signals.map(({ aborted }) => aborted)).toEqual([false, true]);
        });

        it('shows what goes wrong before it starts', async () => {
            const { events, config } = recordEvents();
            const stopPreview = () => Promise.reject(new Error('EBUSY: file is open'));

            await expect(createController({ ...config, stopPreview }).export())
                .resolves.toEqual({ ok: false, error: 'EBUSY: file is open' });
            expect(events).toEqual(['error: The export failed: EBUSY: file is open']);
        });

        it('does not start while the command has errors', async () => {
            const { events, config } = recordEvents();
            const controller = createController(config);
            addError(controller);

            await expect(controller.export()).resolves.toMatchObject({ ok: false });
            expect(events).toEqual(['error: Before the export:\n• Give the preset a name.']);
        });
    });
});

function createController(config: Partial<PandocExportControllerConfig> = {}): PandocExportController {
    return new PandocExportController({
        profiles: PROFILES,
        catalog: BUNDLED_CATALOG,
        currentFile: FILE,
        outputFolder: '/exports',
        platform: { os: 'linux' },
        notices: {
            showProgress: () => () => undefined,
            showError: () => undefined,
            showProblem: () => undefined,
            showSuccess: () => undefined
        },
        createTemplateContext: outputPath => buildTemplateVariableContext(buildExportVariables({
            vault: { adapter: { getBasePath: () => '/vault' } },
            currentFile: FILE,
            outputPath,
            pluginDir: '/vault/.obsidian/plugins/pem'
        })),
        renderPreview: async () => ({ status: 'ready' }),
        stopPreview: async () => undefined,
        runExport: async () => ({ ok: true, outputPath: '/exports/note.html' }),
        ...config
    });
}

function createPreviewController(outputPath = '${outputPath}') {
    const renderPreview = jest.fn(async (_request: PandocPreviewRequest): Promise<PandocPreviewResult> => ({ status: 'ready' }));
    const profiles = [{ ...PROFILES[0], outputPath } as ExportProfile, ...PROFILES.slice(1)];

    return { controller: createController({ profiles, renderPreview }), renderPreview };
}

function recordEvents() {
    const events: string[] = [];
    const config: Partial<PandocExportControllerConfig> = {
        notices: {
            showProgress: message => {
                events.push(`progress: ${message}`);
                return () => events.push('progress closed');
            },
            showError: message => events.push(`error: ${message}`),
            showProblem: problem => events.push(`problem: ${problem.title}`),
            showSuccess: message => events.push(`success: ${message}`)
        },
        stopPreview: async () => {
            events.push('stop preview');
        },
        runExport: async () => {
            events.push('export');
            return { ok: true, outputPath: '/exports/note.html' };
        }
    };

    return { events, config };
}

/** A preset must have a name. */
function addError(controller: PandocExportController): void {
    controller.presets.selectedDraft().name = '';
}
