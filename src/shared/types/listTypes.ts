/**
 * Type definitions for list-related interfaces and types
 */

export type FancyListType = 'upper-alpha' | 'lower-alpha' | 'upper-roman' | 'lower-roman' | 'decimal' | 'hash';

/**
 * Represents indentation measurements in both visual columns and raw text length
 */
export interface IndentMetrics {
    visualLength: number;
    textLength: number;
}

/**
 * List item for renumbering operations
 */
export interface ListItem {
    lineNum: number;
    marker: string;
    punctuation: string;
    spaces: string;
    content: string;
    isRoman: boolean;
    isAlpha: boolean;
}

/**
 * Definition list structure
 */
export interface DefinitionList {
    terms: DefinitionTerm[];
}

/**
 * Definition term with associated definitions
 */
export interface DefinitionTerm {
    text: string;
    lineNumber: number;
    definitions: DefinitionItem[];
}

/**
 * Individual definition item
 */
export interface DefinitionItem {
    text: string;
    lineNumber: number;
    marker: string;
}

export interface FancyListMarker {
    indent: string;
    marker: string;
    type: FancyListType;
    delimiter: '.' | ')' | '()' | '';
    value?: string;
}
