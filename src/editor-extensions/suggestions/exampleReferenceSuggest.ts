import {
    Editor,
    EditorPosition,
    EditorSuggest,
    EditorSuggestContext,
    EditorSuggestTriggerInfo
} from 'obsidian';

import type { PandocExtendedMarkdownPlugin } from '../../core/main';
import { isSyntaxFeatureEnabled } from '../../shared/types/settingsTypes';
import { DocumentExamples } from '../../shared/document/documentExamples';
import { createBlockOptions } from '../../shared/blocks/blockOptions';
import {
    createPreview,
    findOpenReference,
    insertReference,
    matchesQuery,
    renderSuggestionContent
} from './suggestionUtils';

interface ExampleSuggestion {
    label: string;
    preview: string;
}

/** Suggests the labels of examples after `(@`. */
export class ExampleReferenceSuggest extends EditorSuggest<ExampleSuggestion> {
    constructor(private readonly plugin: PandocExtendedMarkdownPlugin) {
        super(plugin.app);
    }

    onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
        return isSyntaxFeatureEnabled(this.plugin.settings, 'enableExampleLists')
            ? findOpenReference(editor, cursor, '(@', ')')
            : null;
    }

    getSuggestions({ editor, query }: EditorSuggestContext): ExampleSuggestion[] {
        const options = createBlockOptions(this.plugin.settings);
        return DocumentExamples.read(editor.getValue(), options).all
            .filter(({ label, isDuplicate }) => label && !isDuplicate && matchesQuery(query, label))
            .map(({ label, content }) => ({ label: label ?? '', preview: createPreview(content) }))
            .sort((left, right) => left.label.localeCompare(right.label));
    }

    renderSuggestion({ label, preview }: ExampleSuggestion, el: HTMLElement): void {
        renderSuggestionContent(el, preview).setText(`@${label}`);
    }

    selectSuggestion({ label }: ExampleSuggestion): void {
        if (this.context) {
            insertReference(this.context, `(@${label}`, ')');
        }
    }
}
