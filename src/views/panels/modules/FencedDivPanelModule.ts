import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { PanelIdentityPart, PanelItemSpec } from './PanelTypes';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { BasePanelModule, PanelNote } from './BasePanelModule';

export class FencedDivPanelModule extends BasePanelModule {
    id = 'fenced-divs';
    displayName = 'Fenced Divs';
    icon = ICONS.FENCED_DIV_SVG;

    protected readonly appearance = {
        containerClassName: CSS_CLASSES.FENCED_DIV_PANEL_CONTAINER,
        emptyClassName: CSS_CLASSES.FENCED_DIV_PANEL_EMPTY,
        emptyMessage: MESSAGES.NO_FENCED_DIVS
    };

    protected createItems({ divs }: PanelNote): PanelItemSpec[] {
        return divs.all.map(div => {
            const { label, blockTitleText, classes } = div.reference;
            return {
                key: label || `${blockTitleText}:${classes.join('.')}`,
                rowClassName: CSS_CLASSES.FENCED_DIV_PANEL_ROW,
                contentClassName: CSS_CLASSES.FENCED_DIV_PANEL_CONTENT,
                identityParts: this.createIdentityParts(div.reference),
                ...this.renderMarkdown(div.content),
                navigationLabel: `Go to ${blockTitleText || 'fenced div'} content in source`,
                onContentActivate: () => this.navigateToSource({ line: div.contentLine, ch: 0 })
            };
        });
    }

    private createIdentityParts({ label, blockTitleText }: FencedDivReference): PanelIdentityPart[] {
        const title: PanelIdentityPart = {
            text: blockTitleText,
            kind: 'title',
            className: CSS_CLASSES.FENCED_DIV_PANEL_TITLE
        };
        if (!label) {
            return [title];
        }
        const reference = `@${label}`;
        return [title, {
            text: reference,
            kind: 'token',
            className: CSS_CLASSES.FENCED_DIV_PANEL_LABEL,
            actionLabel: `Copy fenced div reference ${reference}`,
            onActivate: () => this.copyText(reference)
        }];
    }
}
