import {
    Editor,
    EditorPosition,
    EditorSuggest,
    EditorSuggestContext,
    EditorSuggestTriggerInfo
} from 'obsidian';

import { CSS_CLASSES } from '../../core/constants';
import type { PandocExtendedMarkdownPlugin } from '../../core/main';
import { isCustomLabelListsEnabled } from '../../shared/types/settingsTypes';
import { DocumentLabels } from '../../shared/document/documentLabels';
import { createTableOptions } from '../../shared/blocks/blockOptions';
import {
    createPreview,
    findOpenReference,
    insertReference,
    matchesQuery,
    renderSuggestionContent
} from './suggestionUtils';

/** Text of a label, or a placeholder such as `(#a)` with its number. */
interface LabelPart {
    source: string;
    number: number | null;
}

interface CustomLabelSuggestion {
    /** The label as in the source, which is also what references have. */
    label: string;
    parts: LabelPart[];
    preview: string;
}

/** Suggests custom labels after `{::`, and shows the numbers of their placeholders. */
export class CustomLabelReferenceSuggest extends EditorSuggest<CustomLabelSuggestion> {
    constructor(private readonly plugin: PandocExtendedMarkdownPlugin) {
        super(plugin.app);
    }

    onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
        return isCustomLabelListsEnabled(this.plugin.settings)
            ? findOpenReference(editor, cursor, '{::', '}')
            : null;
    }

    getSuggestions({ editor, query }: EditorSuggestContext): CustomLabelSuggestion[] {
        const labels = DocumentLabels.read(editor.getValue(), createTableOptions(this.plugin.settings));
        const suggestions = new Map<string, CustomLabelSuggestion>();
        for (const { rawLabel, label, content } of labels.all) {
            // The number of a placeholder can be typed as well.
            if (!suggestions.has(rawLabel) && matchesQuery(query, rawLabel, label)) {
                suggestions.set(rawLabel, {
                    label: rawLabel,
                    parts: rawLabel.split(/(\(#[^)]+\))/).filter(Boolean).map(source => ({
                        source,
                        number: source.startsWith('(#')
                            ? labels.placeholders.getPlaceholderNumber(source.slice(2, -1))
                            : null
                    })),
                    preview: createPreview(content)
                });
            }
        }
        return [...suggestions.values()].sort((left, right) => left.label.localeCompare(right.label));
    }

    renderSuggestion({ parts, preview }: CustomLabelSuggestion, el: HTMLElement): void {
        const title = renderSuggestionContent(el, preview);
        title.setText('::');
        for (const { source, number } of parts) {
            if (number === null) {
                title.createSpan({ text: source });
            } else {
                title.createSpan({ cls: CSS_CLASSES.SUGGESTION_NUMBER, text: String(number) });
                title.createSpan({ cls: CSS_CLASSES.SUGGESTION_PLACEHOLDER, text: source });
            }
        }
    }

    selectSuggestion({ label }: CustomLabelSuggestion): void {
        if (this.context) {
            insertReference(this.context, `{::${label}`, '}');
        }
    }
}
