export interface FencedDivAttributes {
    id?: string;
    classes: string[];
    keyValues: Map<string, string>;
}

/** What is shown for a fenced div, in front of it and in references to it. */
export interface FencedDivTitles {
    /** What a reference shows, such as `Theorem 1`. */
    referenceText: string;
    /** The title in front of the div, or an empty string if it has none. */
    blockTitleText: string;
}

export interface FencedDivReference extends FencedDivTitles {
    /** The id of the div, which can be empty. */
    label: string;
    /** The text in the div. */
    readonly content: string;
}
