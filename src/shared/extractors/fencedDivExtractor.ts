import type { FencedDivReference } from '../types/fencedDivTypes';
import type { PandocExtendedMarkdownSettings } from '../types/settingsTypes';

import { DocumentDivs } from '../utils/documentDivs';

/** What the panel shows of a fenced div. */
export interface FencedDivPanelItem extends Pick<FencedDivReference,
    'label' | 'title' | 'classes' | 'content' | 'referenceText' | 'blockTitleText'> {
    lineNumber: number;
    contentLineNumber: number;
    position: { line: number; ch: number };
    contentPosition: { line: number; ch: number };
}

export function extractFencedDivs(
    content: string,
    settings: PandocExtendedMarkdownSettings
): FencedDivPanelItem[] {
    return DocumentDivs.read(content.split('\n'), settings).all.map(div => {
        const { contentLine, reference, startLine } = div;
        const { label, title, classes, referenceText, blockTitleText } = reference;
        return {
            label,
            title,
            classes,
            referenceText,
            blockTitleText,
            // Joining the lines of nested divs takes long, and few contents are shown.
            get content() {
                return div.content;
            },
            lineNumber: startLine,
            contentLineNumber: contentLine,
            position: { line: startLine, ch: 0 },
            contentPosition: { line: contentLine, ch: 0 }
        };
    });
}
