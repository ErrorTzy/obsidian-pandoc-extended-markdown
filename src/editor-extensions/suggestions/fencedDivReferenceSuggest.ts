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
import { findCitations } from '../../shared/inline/citations';
import {
    createPreview,
    insertReference,
    matchesQuery,
    renderSuggestionContent
} from './suggestionUtils';

const CITATION_QUERY_STOP = /[\s,;)\]}]/;

interface FencedDivSuggestion {
    label: string;
    preview: string;
}

/** Suggests the ids of fenced divs after `@`, unless other suggestions open there. */
export class FencedDivReferenceSuggest extends EditorSuggest<FencedDivSuggestion> {
    constructor(private readonly plugin: PandocExtendedMarkdownPlugin) {
        super(plugin.app);
    }

    onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
        if (!isFencedDivExtrasEnabled(this.plugin.settings)) {
            return null;
        }

        const line = editor.getLine(cursor.line);
        const startIndex = line.slice(0, cursor.ch).lastIndexOf('@');
        const query = line.slice(startIndex + 1, cursor.ch);
        const isOpen = startIndex >= 0 && !CITATION_QUERY_STOP.test(query) &&
            !belongsToOthers(line.slice(0, startIndex)) &&
            isCitation(line.slice(0, startIndex), line.slice(cursor.ch));
        if (!isOpen) {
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

/**
 * Whether other suggestions open for an `@` after a text: those for examples after `(`, and those of
 * plugins for bibliographies where a citation in brackets starts, as in `[@` and `[@one; @`.
 */
function belongsToOthers(before: string): boolean {
    const text = before.replace(/-$/, '').trimEnd();
    const isInBrackets = text.lastIndexOf('[') > text.lastIndexOf(']');
    return text.endsWith('(') || text.endsWith('[') || (isInBrackets && text.endsWith(';'));
}

/** Whether a key between two texts is a citation, and not a part of an address or code. */
function isCitation(before: string, after: string): boolean {
    return findCitations(`${before}@x${after}`, () => true).some(({ parts }) => parts.some(
        ({ key, start, end }) => key !== undefined && start <= before.length && before.length < end
    ));
}
