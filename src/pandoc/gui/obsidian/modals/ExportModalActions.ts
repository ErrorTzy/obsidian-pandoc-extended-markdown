import { createPandocExportManager } from '../export';
import type {
    ObsidianPandocGuiDependencies
} from '../dependencies';
import {
    type PandocControllerPreviewRequest,
    type PandocCoreExportController,
    type PandocExportSettings,
    type PandocPreviewPlan
} from '../../../core';
import { PandocPreviewManager } from '../previewManager';
import {
    ObsidianPandocPreviewRendererPort
} from '../renderers';
import type { PandocExportPlugin } from '../exportPlugin';

interface ExportModalActionsConfig {
    plugin: PandocExportPlugin;
    dependencies: ObsidianPandocGuiDependencies;
    getController(): PandocCoreExportController | undefined;
    getPreviewBodyEl(): HTMLElement | undefined;
    setPreviewStatus(text: string): void;
    setPreviewMessage(text: string): void;
    close(): void;
}

export class PandocExportModalActions {
    private readonly config: ExportModalActionsConfig;
    private previewManager?: PandocPreviewManager;
    private previewRenderer?: ObsidianPandocPreviewRendererPort;
    private refreshTimer?: number;
    private previewInFlight = false;
    private previewQueued = false;
    private disposed = false;

    constructor(config: ExportModalActionsConfig) {
        this.config = config;
    }

    /** Unlike `cleanup`, which also runs before an export, this ends the preview for good. */
    dispose(): void {
        this.disposed = true;
        this.previewRenderer?.dispose();
        void this.cleanup();
    }

    cleanup(): Promise<void> | undefined {
        window.clearTimeout(this.refreshTimer);
        return this.previewManager?.cleanup();
    }

    refreshPreviewDebounced(delay = this.previewDelayMs()): void {
        window.clearTimeout(this.refreshTimer);
        if (this.disposed) return;
        this.refreshTimer = window.setTimeout(() => {
            void this.refreshPreview();
        }, delay);
    }

    async refreshPreview(): Promise<void> {
        const container = this.config.getPreviewBodyEl();
        const controller = this.config.getController();
        if (!container || !controller) return;

        if (this.previewInFlight) {
            this.previewQueued = true;
            this.config.setPreviewStatus('Preview pending');
            return;
        }
        this.config.setPreviewStatus('Refreshing...');
        container.empty();
        container.createEl('p', {
            cls: 'pem-pandoc-preview-message',
            text: 'Rendering preview...'
        });

        this.previewInFlight = true;
        try {
            const result = await controller.refreshPreview();
            if (!result.artifact && !result.error) {
                this.config.setPreviewStatus('Preview pending');
                return;
            }

            this.config.setPreviewStatus(result.error ?
                this.statusForPreviewError(result.error) :
                'Preview ready'
            );
            if (result.error) {
                this.config.setPreviewMessage(result.error);
            }
        } catch (error) {
            this.config.setPreviewStatus('Preview failed');
            this.config.setPreviewMessage(error instanceof Error ? error.message : String(error));
        } finally {
            this.previewInFlight = false;
            if (this.previewQueued) {
                this.previewQueued = false;
                this.refreshPreviewDebounced(0);
            }
        }
    }

    async export(): Promise<void> {
        const controller = this.config.getController();
        if (!controller) return;

        const result = await controller.export();
        if (result.ok) {
            this.config.close();
        }
    }

    async renderPreview(request: PandocControllerPreviewRequest): Promise<PandocPreviewPlan> {
        const container = this.config.getPreviewBodyEl();
        if (!container) {
            return { error: 'Pandoc preview container is not ready.' };
        }

        this.previewRenderer?.dispose();
        this.previewRenderer = new ObsidianPandocPreviewRendererPort(container);
        return await this.getPreviewManager().refresh({
            ...request,
            renderer: this.previewRenderer
        }) ?? {};
    }

    private getPreviewManager(): PandocPreviewManager {
        if (!this.previewManager) {
            this.previewManager = new PandocPreviewManager({
                exportManager: {
                    previewFile: (request, outputPath) =>
                        createPandocExportManager(this.config.plugin, this.config.dependencies)
                            .previewFile(request, outputPath),
                    convertPreviewFile: request =>
                        createPandocExportManager(this.config.plugin, this.config.dependencies)
                            .convertPreviewFile(request)
                },
                settings: this.settings(),
                makeTempPath: (extension, runId) =>
                    this.config.dependencies.makePreviewTempPath(extension, runId),
                system: this.config.dependencies.exportSystem
            });
        }

        return this.previewManager;
    }

    private previewDelayMs(): number {
        return this.settings().preview.debounceMs;
    }

    private statusForPreviewError(error: string): string {
        if (error.startsWith('Preview is available')) return 'Preview unavailable';
        if (error.startsWith('Fix command errors')) return 'Preview blocked';

        return 'Preview failed';
    }

    private settings(): PandocExportSettings {
        return this.config.plugin.settings.pandocExport!;
    }
}
