import { Text } from '@codemirror/state';

import { PandocExtendedMarkdownSettings } from '../../core/settings';
import {
    isFencedDivExtrasEnabled,
    isSyntaxFeatureEnabled
} from '../types/settingsTypes';
import { CodeRegion } from '../types/codeTypes';
import {
    allowsFencedDivOpeningAfterLine,
    isFencedDivClosing,
    parseFencedDivOpening
} from '../../live-preview/pipeline/structural/fencedDiv/parser';
import {
    getMarkdownCodeFenceMarker,
    isCodeRegionEndLine,
    isLineInCodeRegion,
    isMarkdownCodeFenceClosing
} from '../../live-preview/pipeline/utils/codeDetection';
import { BlockContent } from '../utils/blockContent';
import {
    FencedDivTypeCounters,
    createFencedDivReferenceMetadata,
    getFencedDivTitle
} from '../utils/fencedDivReferenceMetadata';

export interface FencedDivPanelItem {
    title: string;
    label: string;
    content: string;
    classes: string[];
    typeLabel: string;
    typeKey: string;
    number: number;
    numberParts: number[];
    numberingEnabled: boolean;
    referenceText: string;
    blockTitleText: string;
    lineNumber: number;
    contentLineNumber: number;
    position: { line: number; ch: number };
    contentPosition: { line: number; ch: number };
}

interface ActiveFencedDiv {
    item: FencedDivPanelItem;
    content: BlockContent;
    firstContentLineNumber?: number;
}

export function extractFencedDivs(
    content: string,
    settings: PandocExtendedMarkdownSettings
): FencedDivPanelItem[] {
    return extractFencedDivsFromDoc(Text.of(content.split('\n')), settings);
}

export function extractFencedDivsFromDoc(
    doc: Text,
    settings: PandocExtendedMarkdownSettings,
    codeRegions?: CodeRegion[]
): FencedDivPanelItem[] {
    const items: FencedDivPanelItem[] = [];
    if (!isSyntaxFeatureEnabled(settings, 'enableFencedDivs')) {
        return items;
    }

    const stack: ActiveFencedDiv[] = [];
    let canOpenAtCurrentLine = true;
    let fallbackCodeFenceMarker: string | undefined;
    const typeCounters: FencedDivTypeCounters = new Map();
    const includeExtras = isFencedDivExtrasEnabled(settings);

    for (let lineNum = 1; lineNum <= doc.lines; lineNum++) {
        const line = doc.line(lineNum);

        if (codeRegions && isLineInCodeRegion(lineNum, doc, codeRegions)) {
            canOpenAtCurrentLine = isCodeRegionEndLine(line, codeRegions);
            continue;
        }

        if (fallbackCodeFenceMarker) {
            if (isMarkdownCodeFenceClosing(line.text, fallbackCodeFenceMarker)) {
                fallbackCodeFenceMarker = undefined;
                canOpenAtCurrentLine = true;
            } else {
                canOpenAtCurrentLine = false;
            }
            continue;
        }

        const openingCodeFenceMarker = getMarkdownCodeFenceMarker(line.text);
        if (openingCodeFenceMarker) {
            fallbackCodeFenceMarker = openingCodeFenceMarker;
            canOpenAtCurrentLine = false;
            continue;
        }

        const opening = canOpenAtCurrentLine
            ? parseFencedDivOpening(line.text, settings)
            : null;

        if (opening) {
            const title = includeExtras ? getFencedDivTitle(opening) : '';
            const metadata = createFencedDivReferenceMetadata(
                title,
                includeExtras ? opening.classes : [],
                typeCounters
            );
            const content = BlockContent.start(stack[stack.length - 1]?.content);
            const item: FencedDivPanelItem = {
                title: metadata.title,
                label: opening.id || '',
                get content() {
                    return content.text;
                },
                classes: opening.classes,
                typeLabel: metadata.typeLabel,
                typeKey: metadata.typeKey,
                number: metadata.number,
                numberParts: metadata.numberParts,
                numberingEnabled: metadata.numberingEnabled,
                referenceText: metadata.referenceText,
                blockTitleText: metadata.blockTitleText,
                lineNumber: lineNum - 1,
                contentLineNumber: lineNum - 1,
                position: { line: lineNum - 1, ch: 0 },
                contentPosition: { line: lineNum - 1, ch: 0 }
            };

            items.push(item);
            stack.push({ item, content });
            canOpenAtCurrentLine = true;
            continue;
        }

        if (isFencedDivClosing(line.text) && stack.length > 0) {
            closeActiveDiv(stack.pop());
            canOpenAtCurrentLine = true;
            continue;
        }

        stack[stack.length - 1]?.content.addLine(line.text);
        // If a div has a line already, then so do the divs around it.
        for (let index = stack.length - 1;
            index >= 0 && stack[index].firstContentLineNumber === undefined; index--) {
            stack[index].firstContentLineNumber = lineNum - 1;
        }
        canOpenAtCurrentLine = allowsFencedDivOpeningAfterLine(line.text);
    }

    while (stack.length > 0) {
        closeActiveDiv(stack.pop());
    }

    return items;
}

function closeActiveDiv(activeDiv?: ActiveFencedDiv): void {
    if (!activeDiv) {
        return;
    }

    const { item, content, firstContentLineNumber } = activeDiv;
    if (firstContentLineNumber !== undefined && content.hasText) {
        item.contentLineNumber = firstContentLineNumber;
        item.contentPosition = { line: firstContentLineNumber, ch: 0 };
    }
    content.end();
}
