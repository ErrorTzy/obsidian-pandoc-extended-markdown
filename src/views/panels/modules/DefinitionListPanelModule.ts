import { MarkdownView } from 'obsidian';

import { CSS_CLASSES, ICONS, MESSAGES } from '../../../core/constants';

import { DefinedTerm, readDefinedTerms } from '../../../shared/utils/documentDefinitions';
import { createTableOptions } from '../../../shared/utils/tableOptions';

import { BasePanelModule } from './BasePanelModule';
import { PanelItemSpec } from './PanelTypes';

export class DefinitionListPanelModule extends BasePanelModule {
    id = 'definition-lists';
    displayName = 'Definition Lists';
    icon = ICONS.DEFINITION_LIST_SVG;

    private definitionItems: DefinedTerm[] = [];

    protected cleanupModuleData(): void {
        this.definitionItems = [];
    }

    protected extractData(content: string): void {
        this.definitionItems = readDefinedTerms(content, createTableOptions(this.plugin.settings));
    }

    protected renderContent(activeView: MarkdownView): void {
        this.renderCollection({
            title: this.displayName,
            containerClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_CONTAINER,
            emptyClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_EMPTY,
            emptyMessage: MESSAGES.NO_DEFINITION_LISTS,
            items: this.createItems(activeView)
        });
    }

    protected showNoFileMessage(): void {
        if (!this.containerEl) return;
        this.containerEl.createEl('div', {
            text: MESSAGES.NO_ACTIVE_FILE,
            cls: CSS_CLASSES.DEFINITION_LIST_VIEW_EMPTY
        });
        this.definitionItems = [];
    }

    private createItems(activeView: MarkdownView): PanelItemSpec[] {
        const occurrences = new Map<string, number>();
        return this.definitionItems.map(item => {
            const term = this.renderMarkdown(item.term);
            const occurrence = occurrences.get(item.term) ?? 0;
            occurrences.set(item.term, occurrence + 1);
            return {
                key: `definition:${item.term}:${occurrence}`,
                rowClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_ROW,
                contentClassName: CSS_CLASSES.DEFINITION_LIST_VIEW_DEFINITIONS,
                identityParts: [{
                    text: item.term,
                    kind: 'title',
                    className: CSS_CLASSES.DEFINITION_LIST_VIEW_TERM,
                    renderedText: term.renderedText,
                    render: term.renderContent
                }],
                ...this.renderMarkdown(...item.definitions),
                navigationLabel: `Go to definition term ${item.term} in source`,
                onContentActivate: () => this.navigateToSource(activeView, item.position)
            };
        });
    }
}
