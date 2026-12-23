import { Text } from '@codemirror/state';

import type { PandocExtendedMarkdownSettings } from '../../core/settings';
import type { DocumentSpan } from '../../shared/underline/documentSpans';

import { isSyntaxFeatureEnabled } from '../../shared/types/settingsTypes';
import { findDocumentSpans } from '../../shared/underline/documentSpans';
import { mayContainUnderline } from '../../shared/underline/inlineSpans';
import { createTableOptions } from '../../shared/utils/tableOptions';

interface ScannedDocument {
    settingsKey: string;
    spans: readonly DocumentSpan[];
}

/** The cursor moves much more often than the document changes. */
const scannedDocuments = new WeakMap<Text, ScannedDocument>();

/** Find the underlined text of a document, with the links and math inside it. */
export function scanUnderlines(
    doc: Text,
    settings: PandocExtendedMarkdownSettings
): readonly DocumentSpan[] {
    if (!isSyntaxFeatureEnabled(settings, 'enableUnderline')) {
        return [];
    }
    const options = createTableOptions(settings);
    const settingsKey = JSON.stringify([
        options,
        settings.enableFencedDivs,
        settings.enableReadableFencedDivSyntax
    ]);
    const scanned = scannedDocuments.get(doc);
    if (scanned?.settingsKey === settingsKey) {
        return scanned.spans;
    }
    const text = doc.toString();
    const spans = mayContainUnderline(text) ? findDocumentSpans(text.split('\n'), options) : [];
    scannedDocuments.set(doc, { settingsKey, spans });
    return spans;
}
