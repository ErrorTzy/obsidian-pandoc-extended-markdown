import { Text } from '@codemirror/state';

import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';
import type { DocumentSpan } from '../../shared/textStyles/documentSpans';

import { findDocumentSpans } from '../../shared/textStyles/documentSpans';
import { getEnabledTextStyles, mayContainStyledText } from '../../shared/textStyles/textStyles';
import { withErrorBoundary } from '../../shared/errorHandler';
import { createBlockOptions } from '../../shared/blocks/blockOptions';

interface ScannedDocument {
    settingsKey: string;
    spans: readonly DocumentSpan[];
}

/**
 * The cursor moves much more often than the document changes. This is no part of `DocumentScan`, as
 * text styles are also updated whenever Obsidian has parsed more of a long note. That can be between
 * two keystrokes, when the rest of the decorations still waits for the end of the edit.
 */
const scannedDocuments = new WeakMap<Text, ScannedDocument>();

/** Find the styled text of a document, with the links and math inside it. */
export function scanStyledText(
    doc: Text,
    settings: PandocExtendedMarkdownSettings
): readonly DocumentSpan[] {
    const styles = getEnabledTextStyles(settings);
    if (styles.length === 0) {
        return [];
    }
    const options = createBlockOptions(settings);
    const settingsKey = JSON.stringify([
        options,
        styles,
        settings.enableFencedDivs,
        settings.enableReadableFencedDivSyntax
    ]);
    const scanned = scannedDocuments.get(doc);
    if (scanned?.settingsKey === settingsKey) {
        return scanned.spans;
    }
    const text = doc.toString();
    // CodeMirror removes a plugin after an error, with all that it shows in the editor.
    const spans = mayContainStyledText(text)
        ? withErrorBoundary(
            () => findDocumentSpans(text.split('\n'), options, styles), [], 'Find styled text')
        : [];
    scannedDocuments.set(doc, { settingsKey, spans });
    return spans;
}
