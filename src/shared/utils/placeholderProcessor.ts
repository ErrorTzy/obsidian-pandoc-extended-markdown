/**
 * Processes placeholders in custom labels, replacing (#name) with sequential numbers.
 * Each unique placeholder name gets a unique number starting from 1.
 * 
 * @param label - The label containing placeholders
 * @returns The label with placeholders replaced by numbers
 */
import { ListPatterns } from '../patterns';

export interface PlaceholderRange {
    start: number;
    end: number;
    name: string;
}

export function processPlaceholders(label: string): string {
    const placeholderMap = new Map<string, number>();
    let nextNumber = 1;
    
    return label.replace(ListPatterns.PLACEHOLDER_PATTERN, (_match: string, name: string) => {
        if (!placeholderMap.has(name)) {
            placeholderMap.set(name, nextNumber++);
        }
        return placeholderMap.get(name)!.toString();
    });
}

/**
 * Manages placeholder numbering context for a document.
 * Tracks which placeholders have been assigned numbers and maintains consistency.
 */
export class PlaceholderContext {
    private placeholderMap = new Map<string, number>();
    private nextNumber = 1;
    private processedLabels = new Map<string, string>();
    private definedLabels = new Set<string>();  // Track which labels are actually defined
    /** Defined labels without trailing primes, whose variations are all valid references. */
    private definedBaseLabels = new Set<string>();
    private changeCount = 0;

    /** Changes with the labels, so that results which depend on them can be kept until then. */
    get revision(): number {
        return this.changeCount;
    }
    
    /**
     * Process a label with placeholders, maintaining consistent numbering.
     * 
     * @param rawLabel - The raw label with placeholders
     * @returns The processed label with numbers
     */
    processLabel(rawLabel: string): string {
        // Check if we've already processed this exact label
        if (this.processedLabels.has(rawLabel)) {
            return this.processedLabels.get(rawLabel)!;
        }
        
        const processedLabel = rawLabel.replace(ListPatterns.PLACEHOLDER_PATTERN, (_match: string, name: string) => {
            if (!this.placeholderMap.has(name)) {
                this.placeholderMap.set(name, this.nextNumber++);
            }
            return this.placeholderMap.get(name)!.toString();
        });
        
        this.processedLabels.set(rawLabel, processedLabel);
        this.definedLabels.add(processedLabel);  // Mark this label as defined
        this.definedBaseLabels.add(this.getBaseLabel(processedLabel));
        this.changeCount++;
        return processedLabel;
    }
    
    /**
     * Get the number assigned to a placeholder name.
     * 
     * @param name - The placeholder name
     * @returns The assigned number, or null if not found
     */
    getPlaceholderNumber(name: string): number | null {
        return this.placeholderMap.get(name) || null;
    }

    /**
     * Wrapper to expose placeholder values for UI rendering.
     * Returns undefined when the placeholder has not been assigned yet.
     */
    getPlaceholderValue(name: string): number | undefined {
        return this.placeholderMap.get(name);
    }
    
    /**
     * Get the processed version of a label without modifying state.
     * Used for references to existing labels.
     * 
     * A label reference is valid if:
     * 1. It doesn't contain placeholders and has been defined before, OR
     * 2. It contains placeholders that have all appeared in previous list labels
     * 
     * @param rawLabel - The raw label to look up
     * @returns The processed label if valid, null if invalid
     */
    getProcessedLabel(rawLabel: string): string | null {
        // If this exact label was defined, return its processed form
        if (this.processedLabels.has(rawLabel)) {
            return this.processedLabels.get(rawLabel)!;
        }
        
        // For references, only process if the placeholders have been seen before
        let allPlaceholdersKnown = true;
        
        // First check if all placeholders in this label are known
        const matches = [...rawLabel.matchAll(ListPatterns.PLACEHOLDER_PATTERN)];
        for (const match of matches) {
            if (!this.placeholderMap.has(match[1])) {
                allPlaceholdersKnown = false;
                break;
            }
        }
        
        // If not all placeholders are known, this is an undefined reference
        if (!allPlaceholdersKnown && matches.length > 0) {
            return null;
        }
        
        // Process the label with known placeholders
        const processedLabel = rawLabel.replace(ListPatterns.PLACEHOLDER_PATTERN, (match: string, name: string) => {
            return this.placeholderMap.get(name)?.toString() || match;
        });
        
        // For pure expressions (like "(#a)+(#b)"), they don't need to be defined
        // They're valid as long as all placeholders are known
        // But single letters without placeholders are NOT pure expressions - they're labels that need to be defined
        if (this.isPureExpression(rawLabel) && allPlaceholdersKnown && matches.length > 0) {
            return processedLabel;
        }
        
        // Prime variations share an exact base (e.g. Theorem1' and Theorem1''').
        // Prefixes such as Theorem1 must never match a definition of Theorem10.
        if (this.definedBaseLabels.has(this.getBaseLabel(processedLabel))) {
            // This is a valid reference to a variation of a defined label
            return processedLabel;
        }
        
        // Check if this exact processed label is defined
        if (!this.definedLabels.has(processedLabel)) {
            return null;  // This label was never defined
        }
        
        return processedLabel;
    }
    
    /**
     * Check if a label is a pure expression (contains only placeholders and operators).
     * Pure expressions like "(#a)+(#b)" or "P(#a),(#b)" are valid references without needing to be defined.
     * After removing placeholders, checks if remaining characters are only operators, spaces, and simple prefixes.
     * 
     * @param label - The label to check for pure expression pattern
     * @returns true if the label is a pure expression that doesn't need prior definition
     * @throws Does not throw exceptions - handles malformed input gracefully
     * @example
     * isPureExpression("P(#a),(#b)"); // returns true
     * isPureExpression("theorem1");   // returns false (needs definition)
     */
    private isPureExpression(label: string): boolean {
        // Remove all placeholders and see if we're left with only operators and spaces
        const withoutPlaceholders = label.replace(ListPatterns.PLACEHOLDER_PATTERN, '');
        // Check if remaining characters are only operators, spaces, primes, parentheses, commas, and simple prefixes
        // Allow single letter prefixes like "P" in "P(#a),(#b)"
        return ListPatterns.PURE_EXPRESSION_PATTERN.test(withoutPlaceholders);
    }
    
    /**
     * Get the base label without trailing ASCII primes.
     * Used to match variations like "P1'" against defined labels like "P1'''".
     * Enables exact base matching of prime variations.
     * 
     * @param label - The label to extract base form from
     * @returns The base label with trailing primes/quotes removed
     * @throws Does not throw exceptions - handles all string input safely
     * @example
     * getBaseLabel("theorem1'''"); // returns "theorem1"
     * getBaseLabel("P1'");        // returns "P1"
     */
    private getBaseLabel(label: string): string {
        // Remove trailing primes (', '', ''', etc.)
        return ListPatterns.removeTrailingQuotes(label);
    }
    
    /**
     * Reset the context for a new document.
     */
    reset(): void {
        this.placeholderMap.clear();
        this.processedLabels.clear();
        this.definedLabels.clear();
        this.definedBaseLabels.clear();
        this.nextNumber = 1;
        this.changeCount++;
    }
    
    /**
     * Get the current placeholder mappings for debugging.
     */
    getPlaceholderMappings(): Map<string, number> {
        return new Map(this.placeholderMap);
    }
    
    /**
     * Check if a label is defined.
     */
    isLabelDefined(processedLabel: string): boolean {
        return this.definedLabels.has(processedLabel);
    }
}
