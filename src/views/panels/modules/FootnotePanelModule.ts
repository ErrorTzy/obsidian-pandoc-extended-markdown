import { Notice } from 'obsidian';

import type { DefinedNote } from '../../../shared/utils/documentNotes';
import type { PanelItemSpec } from './PanelTypes';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { readDefinedNotes } from '../../../shared/utils/documentNotes';
import { BasePanelModule, PanelNote } from './BasePanelModule';

export class FootnotePanelModule extends BasePanelModule {
    id = 'footnotes';
    displayName = 'Footnotes';
    icon = ICONS.FOOTNOTE_SVG;

    protected readonly appearance = {
        containerClassName: CSS_CLASSES.FOOTNOTE_PANEL_CONTAINER,
        emptyClassName: CSS_CLASSES.FOOTNOTE_PANEL_EMPTY,
        emptyMessage: MESSAGES.NO_FOOTNOTES
    };

    protected createItems({ text, options }: PanelNote): PanelItemSpec[] {
        return readDefinedNotes(text, options).map(footnote => ({
            key: footnote.label,
            rowClassName: CSS_CLASSES.FOOTNOTE_PANEL_ROW,
            contentClassName: CSS_CLASSES.FOOTNOTE_PANEL_CONTENT,
            identityParts: [{
                text: `[^${footnote.label}]`,
                kind: 'token',
                className: CSS_CLASSES.FOOTNOTE_PANEL_INDEX,
                actionLabel: `Go to footnote ${footnote.label} reference`,
                onActivate: () => this.navigateToReference(footnote)
            }],
            ...this.renderMarkdown(footnote.text),
            navigationLabel: `Go to footnote ${footnote.label} definition`,
            onContentActivate: () => this.navigateToSource({ line: footnote.line, ch: 0 })
        }));
    }

    private navigateToReference({ referenceEnd }: DefinedNote): void {
        if (referenceEnd) {
            this.navigateToSource(referenceEnd);
        } else {
            new Notice(MESSAGES.FOOTNOTE_REFERENCE_NOT_FOUND);
        }
    }
}
