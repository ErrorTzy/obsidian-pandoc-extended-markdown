import { type DefinitionDomSignature, normalizeCandidateText } from './definitionSignature';
import {
    MAX_ATTRIBUTES_LENGTH,
    getComparableLength,
    getTextFromNodes,
    matchesCompleteRawDefinitionText
} from './definitionTextMatcher';
import type { ElementTexts } from './elementTexts';

interface NativeDefinitionOwnershipPlan {
    item: HTMLElement;
    kind: 'canonical' | 'raw';
    ownedPrefix: Node[];
}

export interface NativeDefinitionReconciliationOptions {
    /** Get the list to insert, or null if it is not available yet. */
    takeReplacement: () => HTMLElement | null;
    sourceLine: number;
    usedCandidates: Set<HTMLElement>;
    signature: DefinitionDomSignature;
    texts: ElementTexts;
}

/**
 * Replace only the source-owned definition prefix of a native list item.
 * Later block children belong to the containing list item and must retain identity.
 * Returns the list if it was inserted.
 */
export function reconcileNativeListDefinition(
    options: NativeDefinitionReconciliationOptions
): HTMLElement | null {
    const plans = getOwnershipPlans(options);
    const sourceMatched = plans.filter(plan =>
        Number(plan.item.dataset.line) === options.sourceLine
    );
    const plan = sourceMatched.length === 1
        ? sourceMatched[0]
        : plans.length === 1 ? plans[0] : null;
    if (!plan) {
        return null;
    }

    if (plan.kind === 'canonical') {
        options.usedCandidates.add(plan.item);
        return null;
    }
    if (!canApplyRawOwnershipPlan(plan)) {
        return null;
    }
    options.usedCandidates.add(plan.item);
    const replacement = options.takeReplacement();
    if (!replacement) {
        return null;
    }

    plan.item.insertBefore(replacement, plan.ownedPrefix[0]);
    plan.ownedPrefix.forEach(node => plan.item.removeChild(node));
    return replacement;
}

function getOwnershipPlans(
    options: NativeDefinitionReconciliationOptions
): NativeDefinitionOwnershipPlan[] {
    const [term] = options.signature.sequence;
    return options.texts.findListItems([term, normalizeCandidateText(term)])
        .filter(item => !options.usedCandidates.has(item))
        .map(item => getOwnershipPlan(item, options))
        .filter((plan): plan is NativeDefinitionOwnershipPlan => plan !== null);
}

function getOwnershipPlan(
    item: HTMLElement,
    { signature, texts }: NativeDefinitionReconciliationOptions
): NativeDefinitionOwnershipPlan | null {
    const canonicalList = Array.from(item.children).find(child => child.tagName === 'DL' &&
        texts.getSequence(child as HTMLElement) === signature.sequence.join('\n'));
    if (canonicalList) {
        return { item, kind: 'canonical', ownedPrefix: [] };
    }

    // Only a prefix of about the same length is compared, as an item can have thousands of nodes.
    const sourceLength = getComparableLength(signature.sequence.map(normalizeCandidateText).join(''));
    const nodes = Array.from(item.childNodes);
    let length = 0;
    for (const [index, node] of nodes.entries()) {
        length += getComparableLength(getTextFromNodes([node]));
        if (length > sourceLength * 2 + MAX_ATTRIBUTES_LENGTH) {
            break;
        }
        const ownedPrefix = nodes.slice(0, index + 1);
        if (length >= sourceLength &&
            matchesCompleteRawDefinitionText(getTextFromNodes(ownedPrefix), signature)) {
            return { item, kind: 'raw', ownedPrefix };
        }
    }
    return null;
}

function canApplyRawOwnershipPlan(plan: NativeDefinitionOwnershipPlan): boolean {
    return plan.ownedPrefix.length > 0 &&
        plan.ownedPrefix.every(node => node.parentNode === plan.item);
}
