const LEADING_RULE = /^-(?:[ \t]*-){2,}(?=[ \t]*(?:\n|$))/;

/**
 * Write a rule at the start of a fragment with other characters. Obsidian takes `---` for the
 * start of properties there, and `- ---` for a rule instead of a list item with one.
 */
export function keepLeadingRule(markdown: string): string {
    return markdown.replace(LEADING_RULE, '***');
}
