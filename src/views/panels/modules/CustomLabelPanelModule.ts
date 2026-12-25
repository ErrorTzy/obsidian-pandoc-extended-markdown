import type { PanelItemSpec } from './PanelTypes';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { BasePanelModule, PanelNote } from './BasePanelModule';

export class CustomLabelPanelModule extends BasePanelModule {
    id = 'custom-labels';
    displayName = 'Custom Labels';
    icon = ICONS.CUSTOM_LABEL_SVG;

    protected readonly appearance = {
        containerClassName: CSS_CLASSES.CUSTOM_LABEL_VIEW_CONTAINER,
        emptyClassName: CSS_CLASSES.CUSTOM_LABEL_VIEW_EMPTY,
        emptyMessage: MESSAGES.NO_CUSTOM_LABELS
    };

    protected createItems({ labels }: PanelNote): PanelItemSpec[] {
        // Those in footnotes are numbered where these are referred to, but listed where they are.
        const items = [...labels.all].sort((left, right) => left.line - right.line);
        return items.map(({ label, rawLabel, content, line }) => {
            const syntax = `{::${rawLabel}}`;
            return {
                key: rawLabel,
                rowClassName: CSS_CLASSES.CUSTOM_LABEL_VIEW_ROW,
                contentClassName: CSS_CLASSES.CUSTOM_LABEL_VIEW_CONTENT,
                identityParts: [{
                    text: label,
                    kind: 'token',
                    className: CSS_CLASSES.CUSTOM_LABEL_VIEW_LABEL,
                    actionLabel: `Copy custom label ${syntax}`,
                    onActivate: () => this.copyText(syntax)
                }],
                ...this.renderMarkdown(content),
                navigationLabel: `Go to custom label ${label} in source`,
                onContentActivate: () => this.navigateToSource({ line, ch: 0 })
            };
        });
    }
}
