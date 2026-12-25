import { describe, expect, it, jest } from '@jest/globals';

import { PandocExportController } from '../../../src/pandoc/core/export/exportController';
import { buildExportVariables } from '../../../src/pandoc/core/export/variables';
import { buildTemplateVariableContext } from '../../../src/pandoc/core/templates/templateVariables';
import type { PandocExportControllerConfig } from '../../../src/pandoc/core/export/exportController';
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

    describe('preview', () => {
        it('shows the output format in a file with the extension of the real one', async () => {
            const { controller, renderPreview } = createPreviewController('${outputDir}/${currentFileName}.pdf');

            await expect(controller.refreshPreview()).resolves.toEqual({ status: 'ready' });
            expect(renderPreview).toHaveBeenCalledWith(expect.objectContaining({ to: 'html', extension: '.pdf' }));
        });

        it('is blocked while the command has errors', async () => {
            const { controller, renderPreview } = createPreviewController();
            addError(controller);

            await expect(controller.refreshPreview()).resolves.toMatchObject({ status: 'blocked' });
            expect(renderPreview).not.toHaveBeenCalled();
        });

        it('does not exist for custom commands', async () => {
            const { controller, renderPreview } = createPreviewController();
            controller.presets.select('custom');

            await expect(controller.refreshPreview()).resolves.toEqual({
                status: 'unavailable',
                error: 'Presets with a shell command have no preview.'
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
                'progress: Exporting with Pandoc...',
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

        it('does not start while the command has errors', async () => {
            const { events, config } = recordEvents();
            const controller = createController(config);
            addError(controller);

            await expect(controller.export()).resolves.toMatchObject({ ok: false });
            expect(events).toEqual(['error: Fix 1 Pandoc export error(s) before exporting.']);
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
        notices: { showProgress: () => () => undefined, showError: () => undefined, showSuccess: () => undefined },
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
