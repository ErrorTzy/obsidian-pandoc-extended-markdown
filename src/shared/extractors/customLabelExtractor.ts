import { EditorPosition } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../types/settingsTypes';
import type { TableSettings } from '../utils/tableOptions';

import { isCustomLabelListsEnabled } from '../types/settingsTypes';
import { DocumentLabels } from '../utils/documentLabels';
import { withErrorBoundary } from '../utils/errorHandler';
import { createTableOptions } from '../utils/tableOptions';

export interface CustomLabel {
    label: string;          // What its references show, without parentheses (e.g., "P1")
    syntax: string;         // Its marker in the source (e.g., "{::P(#a)}")
    content: string;        // List content (raw markdown)
    lineNumber: number;     // 0-indexed line number
    position: EditorPosition; // Position in editor
}

type CustomLabelSettings = TableSettings & Pick<PandocExtendedMarkdownSettings, 'enableCustomLabelLists'>;

export function extractCustomLabels(content: string, settings: CustomLabelSettings): CustomLabel[] {
    return withErrorBoundary(() => {
        if (!isCustomLabelListsEnabled(settings)) {
            return [];
        }
        return DocumentLabels.read(content, createTableOptions(settings)).all
            .map(({ label, rawLabel, content: itemContent, line }) => ({
                label,
                syntax: `{::${rawLabel}}`,
                content: itemContent,
                lineNumber: line,
                position: { line, ch: 0 }
            }))
            // Notes are numbered where they are referred to, but listed where they are.
            .sort((left, right) => left.lineNumber - right.lineNumber);
    }, [], 'CustomLabelExtractor.extractCustomLabels');
}
