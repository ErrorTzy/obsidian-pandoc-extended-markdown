import type {
    Editor,
    EditorPosition,
    EditorSuggestContext,
    EditorSuggestTriggerInfo
} from 'obsidian';

import { CSS_CLASSES, TEXT_PROCESSING } from '../../core/constants';

/** Find a reference such as `(@lab` which is not closed yet, and whose label is the query. */
export function findOpenReference(
    editor: Editor,
    cursor: EditorPosition,
    opening: string,
    closing: string
): EditorSuggestTriggerInfo | null {
    const textBefore = editor.getLine(cursor.line).slice(0, cursor.ch);
    const ch = textBefore.lastIndexOf(opening);
    const query = textBefore.slice(ch + opening.length);
    return ch < 0 || query.includes(closing)
        ? null
        : { start: { line: cursor.line, ch }, end: cursor, query };
}

/** Replace what was typed with a reference, and put the cursor behind it. */
export function insertReference(
    { editor, start, end }: EditorSuggestContext,
    reference: string,
    closing = ''
): void {
    const isClosed = closing !== '' && editor.getLine(end.line).startsWith(closing, end.ch);
    editor.replaceRange(isClosed ? reference : `${reference}${closing}`, start, end);
    editor.setCursor({ line: start.line, ch: start.ch + reference.length + closing.length });
}

/** Whether what was typed is the start of one of the names. */
export function matchesQuery(query: string, ...names: string[]): boolean {
    return names.some(name => name.toLowerCase().startsWith(query.toLowerCase()));
}

/** Show a suggestion, and return the element for its title. */
export function renderSuggestionContent(parent: HTMLElement, preview: string): HTMLElement {
    const container = parent.createDiv({ cls: CSS_CLASSES.SUGGESTION_CONTENT });
    const title = container.createDiv({ cls: CSS_CLASSES.SUGGESTION_TITLE });
    container.createDiv({ cls: CSS_CLASSES.SUGGESTION_PREVIEW, text: preview });
    return title;
}

export function createPreview(content: string): string {
    const text = content.replace(/\s+/g, ' ').trim();
    return text.length > TEXT_PROCESSING.PREVIEW_TRUNCATE_LENGTH
        ? text.slice(0, TEXT_PROCESSING.PREVIEW_TRUNCATE_LENGTH) + TEXT_PROCESSING.PREVIEW_ELLIPSIS
        : text || '(no content)';
}
