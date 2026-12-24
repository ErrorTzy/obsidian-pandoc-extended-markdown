import { EditorPosition } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../types/settingsTypes';
import type { TableSettings } from '../utils/tableOptions';

import { ListPatterns } from '../patterns';

import { isCustomLabelListsEnabled } from '../types/settingsTypes';
import { DocumentLabels } from '../utils/documentLabels';
import { withErrorBoundary } from '../utils/errorHandler';
import { createTableOptions } from '../utils/tableOptions';

export interface CustomLabel {
    label: string;          // Rendered label (e.g., "(P1)")
    rawLabel: string;       // Raw label text (e.g., "{::P(#a)}")
    processedLabel: string; // Label after placeholder processing
    content: string;        // List content (raw markdown)
    renderedContent?: string; // Rendered content (with processed references)
    lineNumber: number;     // 0-indexed line number
    position: EditorPosition; // Position in editor
}

type CustomLabelSettings = TableSettings & Pick<PandocExtendedMarkdownSettings, 'enableCustomLabelLists'>;

export function extractCustomLabels(content: string, settings: CustomLabelSettings): CustomLabel[] {
    return withErrorBoundary(() => {
        if (!isCustomLabelListsEnabled(settings)) {
            return [];
        }
        const labels = DocumentLabels.read(content, createTableOptions(settings));
        return labels.all
            .map(({ label, rawLabel, content: itemContent, line }) => ({
                label,
                rawLabel: `{::${rawLabel}}`,
                processedLabel: label,
                content: itemContent,
                renderedContent: ListPatterns.replaceCustomLabelReferences(
                    itemContent,
                    (_match, reference) => labels.getLabel(reference) ?? reference
                ),
                lineNumber: line,
                position: { line, ch: 0 }
            }))
            // Notes are numbered where they are referred to, but listed where they are.
            .sort((left, right) => left.lineNumber - right.lineNumber);
    }, [], 'CustomLabelExtractor.extractCustomLabels');
}
