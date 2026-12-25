import type { PanelItemSpec } from './PanelTypes';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { BasePanelModule, PanelNote } from './BasePanelModule';

export class ExampleListPanelModule extends BasePanelModule {
    id = 'example-lists';
    displayName = 'Example Lists';
    icon = ICONS.EXAMPLE_LIST_SVG;

    protected readonly appearance = {
        containerClassName: CSS_CLASSES.EXAMPLE_LIST_VIEW_CONTAINER,
        emptyClassName: CSS_CLASSES.EXAMPLE_LIST_VIEW_EMPTY,
        emptyMessage: MESSAGES.NO_EXAMPLE_LISTS
    };

    protected createItems({ examples }: PanelNote): PanelItemSpec[] {
        return examples.all.map(({ number, label, content, line }) => {
            const syntax = `(@${label})`;
            return {
                key: `${number}:${label}`,
                rowClassName: CSS_CLASSES.EXAMPLE_LIST_VIEW_ROW,
                contentClassName: CSS_CLASSES.EXAMPLE_LIST_VIEW_CONTENT,
                identityParts: [
                    {
                        text: String(number),
                        kind: 'token',
                        className: CSS_CLASSES.EXAMPLE_LIST_VIEW_NUMBER
                    },
                    {
                        text: `@${label}`,
                        kind: 'token',
                        className: CSS_CLASSES.EXAMPLE_LIST_VIEW_LABEL,
                        actionLabel: `Copy example label ${syntax}`,
                        onActivate: () => this.copyText(syntax)
                    }
                ],
                ...this.renderMarkdown(content),
                navigationLabel: `Go to example ${number} in source`,
                onContentActivate: () => this.navigateToSource({ line, ch: 0 })
            };
        });
    }
}
