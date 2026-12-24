import type { DocumentLabels } from '../../shared/utils/documentLabels';
import type { PlaceholderContext } from '../../shared/utils/placeholderProcessor';

export interface CustomLabelScanResult {
    customLabels: Map<string, string>;        // processed label -> content
    rawToProcessed: Map<string, string>;      // raw label -> processed label
    duplicateLabels: Set<string>;              // labels that appear more than once
    duplicateLineInfo: Map<string, { firstLine: number; firstContent: string }>;  // duplicate label -> first occurrence info
    placeholderContext: PlaceholderContext;    // context for placeholder processing
}

/** Get what the editor shows of the custom labels of its document, such as those which repeat. */
export function createCustomLabelScanResult(labels: DocumentLabels): CustomLabelScanResult {
    const customLabels = new Map<string, string>();
    const rawToProcessed = new Map<string, string>();
    const duplicateLabels = new Set<string>();
    const duplicateLineInfo = new Map<string, { firstLine: number; firstContent: string }>();
    const firstItems = new Map<string, { firstLine: number; firstContent: string }>();

    labels.all.forEach(({ label, rawLabel, content, line }) => {
        rawToProcessed.set(rawLabel, label);
        const first = firstItems.get(label);
        if (first) {
            duplicateLabels.add(label);
            duplicateLineInfo.set(label, first);
            return;
        }
        firstItems.set(label, { firstLine: line + 1, firstContent: content });
        if (content) {
            customLabels.set(label, content);
        }
    });

    return {
        customLabels,
        rawToProcessed,
        duplicateLabels,
        duplicateLineInfo,
        placeholderContext: labels.placeholders
    };
}
