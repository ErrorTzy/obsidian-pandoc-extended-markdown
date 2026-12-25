import { normalizeUnorderedListMarkerOrder } from '../../../shared/types/unorderedListTypes';
import { OrderedListMarkerStyle, normalizeOrderedListMarkerOrder } from '../../../shared/types/orderedListTypes';
import { PandocExtendedMarkdownSettings, isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import {
    findFollowingNode,
    findPreviousNode,
    ListChunk,
    ListNode
} from './listChunk';
import type { MarkerType } from './markerType';

/**
 * Choose the marker for an item which comes to a depth: that of the parent or the child which it
 * joins, or of the nearest item at this depth, or else the next one in the configured order.
 *
 * @param ownMarkerType - The marker of the item. Definitions and other lists never mix.
 * @param joinedMarkerType - The marker of the parent or the child which the item joins
 */
export function resolveMarkerTypeAtDepth(
    chunk: ListChunk,
    lineIndex: number,
    depth: number,
    ownMarkerType: MarkerType,
    joinedMarkerType: MarkerType | null,
    settings: PandocExtendedMarkdownSettings
): MarkerType {
    const isSameFamily = (markerType: MarkerType): boolean =>
        (markerType.kind === 'definition') === (ownMarkerType.kind === 'definition');
    if (joinedMarkerType && isSameFamily(joinedMarkerType)) {
        return joinedMarkerType;
    }

    const isCandidate = (node: ListNode): boolean =>
        node.depth === depth && isSameFamily(node.markerType);
    const nearest = findPreviousNode(chunk, lineIndex, isCandidate) ??
        findFollowingNode(chunk, lineIndex, isCandidate);
    if (nearest) {
        return nearest.markerType;
    }

    switch (ownMarkerType.kind) {
        case 'ordered':
            return { ...ownMarkerType, style: getOrderedStyleAtDepth(chunk, depth, settings) };
        case 'unordered':
            return { ...ownMarkerType, marker: getNextUnorderedMarker(ownMarkerType.marker, settings) };
        case 'definition': {
            const parent = findPreviousNode(chunk, lineIndex, node => node.depth === depth - 1);
            return parent && isSameFamily(parent.markerType) ? parent.markerType : ownMarkerType;
        }
        default:
            return ownMarkerType;
    }
}

export function getNextUnorderedMarker(
    marker: string,
    settings: PandocExtendedMarkdownSettings
): string {
    if (!settings.enableUnorderedListMarkerCycling) {
        return marker;
    }

    const order: readonly string[] = normalizeUnorderedListMarkerOrder(settings.unorderedListMarkerOrder);
    return order[(Math.max(0, order.indexOf(marker)) + 1) % order.length];
}

/** Continue the configured order from the deepest ordered item above a depth. */
function getOrderedStyleAtDepth(
    chunk: ListChunk,
    depth: number,
    settings: PandocExtendedMarkdownSettings
): OrderedListMarkerStyle {
    const available = getAvailableOrderedMarkerStyles(settings);
    const order: OrderedListMarkerStyle[] = available.length > 0 ? available : ['decimal-period'];
    let startDepth = 0;
    let startIndex = -1;
    for (const { markerType, depth: nodeDepth } of chunk.nodes) {
        if (markerType.kind === 'ordered' && nodeDepth < depth && nodeDepth > startDepth) {
            startDepth = nodeDepth;
            // Markers with two parentheses are not in the order, so those below them follow `a.`.
            const style = markerType.style.replace('two-parens', 'period') as OrderedListMarkerStyle;
            startIndex = Math.max(0, order.indexOf(style));
        }
    }
    return order[(startIndex + depth - startDepth) % order.length];
}

/** Get the configured order, where other than decimal markers need their syntax to be enabled. */
export function getAvailableOrderedMarkerStyles(
    settings: Partial<PandocExtendedMarkdownSettings>
): OrderedListMarkerStyle[] {
    return normalizeOrderedListMarkerOrder(settings.orderedListMarkerOrder)
        .filter(style => style.startsWith('decimal') ||
            isSyntaxFeatureEnabled(settings, 'enableFancyLists'));
}
