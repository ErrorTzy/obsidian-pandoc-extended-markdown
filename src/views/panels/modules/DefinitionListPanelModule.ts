import type { PanelItemSpec } from './PanelTypes';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { readDefinedTerms } from '../../../shared/utils/documentDefinitions';
import { BasePanelModule, PanelNote } from './BasePanelModule';

export class DefinitionListPanelModule extends BasePanelModule {
    id = 'definition-lists';
    displayName = 'Definition Lists';
    icon = ICONS.DEFINITION_LIST_SVG;

    protected readonly appearance = {
        containerClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_CONTAINER,
        emptyClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_EMPTY,
        emptyMessage: MESSAGES.NO_DEFINITION_LISTS
    };

    protected createItems({ text, options }: PanelNote): PanelItemSpec[] {
        return readDefinedTerms(text, options).map(({ term, definitions, position }) => {
            const { renderedText, renderContent } = this.renderMarkdown(term);
            return {
                key: term,
                rowClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_ROW,
                contentClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_DEFINITIONS,
                identityParts: [{
                    text: term,
                    kind: 'title',
                    className: CSS_CLASSES.DEFINITION_LIST_VIEW_TERM,
                    renderedText,
                    render: renderContent
                }],
                ...this.renderMarkdown(...definitions),
                navigationLabel: `Go to definition term ${term} in source`,
                onContentActivate: () => this.navigateToSource(position)
            };
        });
    }
}
