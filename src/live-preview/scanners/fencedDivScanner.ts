import { Text } from '@codemirror/state';

import { PandocExtendedMarkdownSettings } from '../../core/settings';
import { extractFencedDivsFromDoc } from '../../shared/extractors/fencedDivExtractor';
import { CodeRegion } from '../../shared/types/codeTypes';
import { FencedDivReference } from '../../shared/types/fencedDivTypes';
import { isFencedDivExtrasEnabled } from '../../shared/types/settingsTypes';

export function scanFencedDivs(
    doc: Text,
    settings: PandocExtendedMarkdownSettings,
    codeRegions?: CodeRegion[]
): Map<string, FencedDivReference> {
    const labels = new Map<string, FencedDivReference>();
    if (!isFencedDivExtrasEnabled(settings)) {
        return labels;
    }

    const items = extractFencedDivsFromDoc(doc, settings, codeRegions);

    for (const item of items) {
        if (!item.label || labels.has(item.label)) {
            continue;
        }

        labels.set(item.label, {
            label: item.label,
            title: item.title,
            titleTemplate: item.title,
            displayName: item.referenceText,
            typeLabel: item.typeLabel,
            typeKey: item.typeKey,
            number: item.number,
            numberParts: item.numberParts,
            numberingEnabled: item.numberingEnabled,
            referenceText: item.referenceText,
            blockTitleText: item.blockTitleText,
            lineNumber: item.lineNumber + 1,
            classes: item.classes,
            // Joining the lines of nested divs takes long, and few contents are shown.
            get content() {
                return item.content;
            }
        });
    }

    return labels;
}
