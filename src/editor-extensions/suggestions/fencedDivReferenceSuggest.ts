import {
    Editor,
    EditorPosition,
    EditorSuggest,
    EditorSuggestContext,
    EditorSuggestTriggerInfo
} from 'obsidian';

import type { PandocExtendedMarkdownPlugin } from '../../core/main';
import { isFencedDivExtrasEnabled } from '../../shared/types/settingsTypes';
import { DocumentDivs } from '../../shared/document/documentDivs';
import {
    createPreview,
    insertReference,
    matchesQuery,
    renderSuggestionContent
} from './suggestionUtils';

const CITATION_QUERY_STOP = /[\s,;)\]}]/;
const WORD_CHARACTER = /[A-Za-z0-9_]/;

interface FencedDivSuggestion {
    label: string;
    preview: string;
}

/** Suggests the ids of fenced divs after `@`, but not within citations in brackets. */
export class FencedDivReferenceSuggest extends EditorSuggest<FencedDivSuggestion> {
    constructor(private readonly plugin: PandocExtendedMarkdownPlugin) {
        super(plugin.app);
    }

    onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
        if (!isFencedDivExtrasEnabled(this.plugin.settings)) {
            return null;
        }

        const line = editor.getLine(cursor.line).substring(0, cursor.ch);
        const startIndex = line.lastIndexOf('@');
        if (startIndex < 0) {
            return null;
        }

        const textBeforeReference = line.substring(0, startIndex);
        const charBeforeReference = textBeforeReference[textBeforeReference.length - 1] || '';
        if (charBeforeReference && WORD_CHARACTER.test(charBeforeReference)) {
            return null;
        }

        const trimmedTextBeforeReference = textBeforeReference.trimEnd();
        if (
            trimmedTextBeforeReference.endsWith('(') ||
            trimmedTextBeforeReference.endsWith('[') ||
            trimmedTextBeforeReference.endsWith(';')
        ) {
            return null;
        }

        const query = line.substring(startIndex + 1);
        if (CITATION_QUERY_STOP.test(query)) {
            return null;
        }

        return {
            start: {
                ch: startIndex,
                line: cursor.line
            },
            end: cursor,
            query
        };
    }

    getSuggestions({ editor, query }: EditorSuggestContext): FencedDivSuggestion[] {
        const { labels } = DocumentDivs.read(editor.getValue().split('\n'), this.plugin.settings);
        return [...labels.values()]
            .filter(({ label, referenceText }) => matchesQuery(query, label, referenceText))
            .map(({ label, referenceText, content }) => ({
                label,
                preview: `${referenceText} - ${createPreview(content)}`
            }))
            .sort((left, right) => left.label.localeCompare(right.label));
    }

    renderSuggestion({ label, preview }: FencedDivSuggestion, el: HTMLElement): void {
        renderSuggestionContent(el, preview).setText(`@${label}`);
    }

    selectSuggestion({ label }: FencedDivSuggestion): void {
        if (this.context) {
            insertReference(this.context, `@${label}`);
        }
    }
}
