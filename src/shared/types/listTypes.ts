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

export interface FancyListMarker {
    indent: string;
    marker: string;
    type: FancyListType;
    delimiter: '.' | ')' | '()' | '';
    value?: string;
}
