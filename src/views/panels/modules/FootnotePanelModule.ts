import { MarkdownView, Notice } from 'obsidian';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { DefinedNote, readDefinedNotes } from '../../../shared/utils/documentNotes';
import { createTableOptions } from '../../../shared/utils/tableOptions';

import { BasePanelModule } from './BasePanelModule';
import { PanelItemSpec } from './PanelTypes';

export class FootnotePanelModule extends BasePanelModule {
    id = 'footnotes';
    displayName = MESSAGES.FOOTNOTE_VIEW_TITLE;
    icon = ICONS.FOOTNOTE_SVG;

    private footnotes: DefinedNote[] = [];

    protected cleanupModuleData(): void {
        this.footnotes = [];
    }

    protected extractData(content: string): void {
        this.footnotes = readDefinedNotes(content, createTableOptions(this.plugin.settings));
    }

    protected renderContent(activeView: MarkdownView): void {
        this.renderCollection({
            title: this.displayName,
            containerClassName: CSS_CLASSES.FOOTNOTE_PANEL_CONTAINER,
            emptyClassName: CSS_CLASSES.FOOTNOTE_PANEL_EMPTY,
            emptyMessage: MESSAGES.NO_FOOTNOTES,
            items: this.createItems(activeView)
        });
    }

    private createItems(activeView: MarkdownView): PanelItemSpec[] {
        const occurrences = new Map<string, number>();
        return this.footnotes.map(footnote => {
            const occurrence = occurrences.get(footnote.label) ?? 0;
            occurrences.set(footnote.label, occurrence + 1);
            return {
                key: `footnote:${footnote.label}:${occurrence}`,
                rowClassName: CSS_CLASSES.FOOTNOTE_PANEL_ROW,
                contentClassName: CSS_CLASSES.FOOTNOTE_PANEL_CONTENT,
                identityParts: [{
                    text: `[^${footnote.label}]`,
                    kind: 'token',
                    className: CSS_CLASSES.FOOTNOTE_PANEL_INDEX,
                    actionLabel: `Go to footnote ${footnote.label} reference`,
                    onActivate: () => this.navigateToReference(activeView, footnote)
                }],
                ...this.renderMarkdown(footnote.text),
                navigationLabel: `Go to footnote ${footnote.label} definition`,
                onContentActivate: () => this.navigateToSource(activeView, { line: footnote.line, ch: 0 })
            };
        });
    }

    private navigateToReference(activeView: MarkdownView, { referenceEnd }: DefinedNote): void {
        if (referenceEnd) {
            this.navigateToSource(activeView, referenceEnd);
        } else {
            new Notice(MESSAGES.FOOTNOTE_REFERENCE_NOT_FOUND);
        }
    }
}
