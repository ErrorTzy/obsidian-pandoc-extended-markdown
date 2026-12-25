import { ListPatterns } from '../patterns';

export interface PlaceholderRange {
    start: number;
    end: number;
    name: string;
}

/**
 * Numbers the placeholders in the custom labels of a document, like (#a) in {::P(#a)}.
 *
 * The labels of all list items have to be processed in their order before any reference is read.
 */
export class PlaceholderContext {
    private readonly numbers = new Map<string, number>();
    private readonly processedLabels = new Map<string, string>();
    /** The labels of list items without primes, as those can be added to any reference. */
    private readonly baseLabels = new Set<string>();

    /** Get the label of a list item, and number its new placeholders. */
    processLabel(rawLabel: string): string {
        let label = this.processedLabels.get(rawLabel);
        if (label === undefined) {
            label = this.replacePlaceholders(rawLabel, name => {
                const number = this.numbers.get(name) ?? this.numbers.size + 1;
                this.numbers.set(name, number);
                return number;
            });
            this.processedLabels.set(rawLabel, label);
            this.baseLabels.add(ListPatterns.removeTrailingQuotes(label));
        }
        return label;
    }

    getPlaceholderNumber(name: string): number | null {
        return this.numbers.get(name) ?? null;
    }

    /**
     * Get the label which a reference shows, or null if there is nothing to refer to.
     *
     * Expressions like (#a)+(#b) or P(#a),(#b) only need placeholders which are known. Everything
     * else has to be the label of a list item, apart from its primes.
     */
    getProcessedLabel(rawLabel: string): string | null {
        const names = Array.from(rawLabel.matchAll(ListPatterns.PLACEHOLDER_PATTERN), ([, name]) => name);
        if (names.some(name => !this.numbers.has(name))) {
            return null;
        }
        const label = this.replacePlaceholders(rawLabel, name => this.numbers.get(name));
        const isKnown = names.length > 0 && isExpression(rawLabel) ||
            this.baseLabels.has(ListPatterns.removeTrailingQuotes(label));
        return isKnown ? label : null;
    }

    private replacePlaceholders(rawLabel: string, getNumber: (name: string) => number | undefined): string {
        return rawLabel.replace(ListPatterns.PLACEHOLDER_PATTERN, (match: string, name: string) =>
            getNumber(name)?.toString() ?? match);
    }
}

function isExpression(label: string): boolean {
    return ListPatterns.PURE_EXPRESSION_PATTERN.test(label.replace(ListPatterns.PLACEHOLDER_PATTERN, ''));
}
