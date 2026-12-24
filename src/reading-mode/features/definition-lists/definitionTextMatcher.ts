import { parsePandocListMarker } from '../../../shared/utils/pandocListMarkers';

import {
    type DefinitionDomSignature,
    normalizeCandidateText
} from './definitionSignature';

/** How much longer a text can be than what is shown of it, because of the attributes of spans. */
export const MAX_ATTRIBUTES_LENGTH = 1000;

// Source/DOM comparison normalizes markup-specific noise but preserves ordering.
export function matchesDefinitionMarkerText(text: string, definitionTexts: string[]): boolean {
    const content = getMarkedText(text);
    return content !== null &&
        definitionTexts.some(definition => content === normalizeCandidateText(definition));
}

/** Get the text after the marker of a definition, or null if there is none. */
export function getMarkedText(text: string): string | null {
    const markerMatch = normalizeCandidateText(text).match(/^[:~•]\s*(.*)$/);
    return markerMatch && normalizeCandidateText(markerMatch[1]);
}

export function matchesLiteralMarkerTermText(text: string, termTexts: string[]): boolean {
    const normalizedText = normalizeCandidateText(text);
    return /^[:~]\s+\S/.test(normalizedText) && termTexts.some(term =>
        normalizedText === normalizeCandidateText(term)
    );
}

export function matchesCompleteRawDefinitionText(
    text: string,
    signature: DefinitionDomSignature
): boolean {
    const lines = text.split('\n')
        .map(normalizeCandidateText)
        .filter(line => line.length > 0);
    // Lines after which the definitions so far can end, most likely first. There is hardly ever
    // more than one, but a list can have thousands of definitions.
    let ends = [0];
    for (const { termText, definitionTexts } of signature.items) {
        const term = normalizeCandidateText(termText);
        ends = ends.filter(end => lines[end] === term).map(end => end + 1);
        for (const definitionText of definitionTexts) {
            const expected = normalizeCandidateText(definitionText);
            ends = Array.from(new Set(ends.flatMap(end => findDefinitionEnds(lines, end, expected))));
        }
        if (ends.length === 0) {
            return false;
        }
    }
    return ends[0] === lines.length;
}

/** Find the lines after which a definition can end which starts with a marker. */
function findDefinitionEnds(lines: string[], markerLine: number, expected: string): number[] {
    const marker = lines[markerLine]?.match(/^[:~•]\s*(.*)$/);
    if (!marker) {
        return [];
    }
    const ends: number[] = [];
    const expectedLength = getComparableLength(expected);
    let content = marker[1];
    let length = getComparableLength(content);
    let end = markerLine + 1;
    while (length <= expectedLength + (content.includes('{') ? MAX_ATTRIBUTES_LENGTH : 0)) {
        if (normalizeCandidateText(content) === expected) {
            ends.push(end);
        }
        if (end >= lines.length) {
            break;
        }
        const next = getRenderedBlockContent(lines[end++]);
        content += ` ${next}`;
        length += getComparableLength(next);
    }
    return ends;
}

/** Count what is always shown of a text, unless it is in the attributes of a span. */
export function getComparableLength(text: string): number {
    return text.replace(/[\s[\]]+/g, '').length;
}

export function matchesRawDefinitionParagraphText(
    text: string,
    signature: DefinitionDomSignature
): boolean {
    const lines = text.split('\n')
        .map(normalizeCandidateText)
        .filter(line => line.length > 0);
    if (lines.length < 2) {
        return false;
    }
    return signature.items.some(item =>
        lines[0] === normalizeCandidateText(item.termText) &&
        matchesDefinitionDescriptions(
            lines.slice(1).join('\n'),
            item.definitionTexts
        )
    );
}

export function matchesDefinitionDescriptions(text: string, expected: string[]): boolean {
    const definitions = getRawDefinitionDescriptions(text);
    return definitions !== null && definitions.length === expected.length &&
        definitions.every((definition, index) =>
            definition === normalizeCandidateText(expected[index])
        );
}

export function getRawDefinitionDescriptions(text: string): string[] | null {
    const lines = text.split('\n')
        .map(normalizeCandidateText)
        .filter(line => line.length > 0);
    const definitions: string[] = [];
    let current: string | null = null;
    for (const line of lines) {
        const marker = line.match(/^[:~•]\s*(.*)$/);
        if (marker) {
            if (current !== null) {
                definitions.push(normalizeCandidateText(current));
            }
            current = marker[1];
            continue;
        }
        if (current === null) {
            return null;
        }
        current += ` ${getRenderedBlockContent(line)}`;
    }
    if (current !== null) {
        definitions.push(normalizeCandidateText(current));
    }
    return definitions;
}

function getRenderedBlockContent(line: string): string {
    const listMarker = parsePandocListMarker(line, true);
    if (listMarker && listMarker.kind !== 'definition') {
        return line.slice(listMarker.markerEnd)
            .trimStart()
            .replace(/^\[[ xX]\]\s*/, '');
    }

    let content = line;
    while (/^ {0,3}>[ \t]?/.test(content)) {
        content = content.replace(/^ {0,3}>[ \t]?/, '');
    }
    return content;
}

export function getTextWithLineBreaks(elem: Element): string {
    const parts: string[] = [];
    elem.childNodes.forEach(node => appendNodeText(node, parts));
    return parts.join('');
}

export function getTextFromNodes(nodes: Node[]): string {
    const parts: string[] = [];
    nodes.forEach(node => appendNodeText(node, parts));
    return parts.join('');
}

function appendNodeText(node: Node, parts: string[]): void {
    if (node.nodeName === 'BR') {
        parts.push('\n');
        return;
    }

    if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent || '');
        return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
        return;
    }
    const element = node as Element;
    if (element.nodeName === 'PRE') {
        return;
    }
    if (element.nodeName === 'CODE') {
        parts.push(element.textContent ?? '');
        return;
    }
    node.childNodes.forEach(child => appendNodeText(child, parts));
}
