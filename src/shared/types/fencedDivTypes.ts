export interface FencedDivAttributes {
    id?: string;
    classes: string[];
    keyValues: Map<string, string>;
}

export interface FencedDivReference {
    label: string;
    title: string;
    titleTemplate?: string;
    displayName: string;
    typeLabel: string;
    typeKey: string;
    number: number;
    numberParts?: number[];
    numberingEnabled?: boolean;
    referenceText: string;
    blockTitleText: string;
    lineNumber: number;
    classes: string[];
    content: string;
}
