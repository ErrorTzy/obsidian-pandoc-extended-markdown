import type { App, TFile } from 'obsidian';

import type { ExtendedMarkdownView } from '../../shared/types/obsidian-extended';

import { findPreviewRenderer } from './previewSections';

interface RefreshedPreview {
    readonly sourcePath: string | null;
    refresh(): void;
}

/**
 * Update what a feature shows in previews after edits, for which Obsidian may have rendered
 * nothing. Only the previews of the changed file are updated if one is given.
 */
export function refreshPreviews(
    app: App,
    previews: WeakMap<HTMLElement, RefreshedPreview>,
    changedFile?: TFile
): void {
    app.workspace.getLeavesOfType('markdown').forEach(({ view }) => {
        const { containerEl, file, previewMode } = view as ExtendedMarkdownView;
        // Notes can also be embedded in the editor.
        (containerEl ?? previewMode?.containerEl)
            ?.querySelectorAll<HTMLElement>('.markdown-preview-section')
            .forEach(container => {
                const preview = previews.get(container);
                // An embedded note has another path than the view, a renamed one an old path.
                const isAffected = !changedFile || changedFile === file ||
                    changedFile.path === preview?.sourcePath;
                if (!preview || !isAffected) {
                    return;
                }
                const renderer = findPreviewRenderer(app, container);
                if (renderer?.onRendered) {
                    renderer.onRendered(() => preview.refresh());
                } else {
                    preview.refresh();
                }
            });
    });
}
