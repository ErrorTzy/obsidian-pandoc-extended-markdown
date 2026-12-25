/**
 * Patterns for single lines and inline syntax. They do not know about code, properties, or math:
 * what a line is in a document is up to `walkPandocBlocks`.
 */

/** Letters and numbers of any script, where `_` and `-` have to be followed by one. */
export const EXAMPLE_LABEL = String.raw`(?:[_-]?[\p{L}\p{N}])+`;

const ROMAN_NUMERAL = 'M*(?:CM)?D?(?:CD)?C*(?:XC)?L?(?:XL)?X*(?:IX)?V?(?:IV)?I*';

/** The number of an item in an ordered list. Pandoc only reads single letters and Roman numerals. */
export const ORDERED_NUMERAL = String.raw`(?:\d+|[A-Za-z]|(?=[IVXLCDM])${ROMAN_NUMERAL}|` +
    `(?=[ivxlcdm])${ROMAN_NUMERAL.toLowerCase()})`;

/** Text such as `p. 3`, which Pandoc takes for a page number. */
export const PAGE_NUMBER = String.raw`p\.[ \t]\d`;

/** The marker of an ordered list, so that words such as `Dr.` and `(see)` are just text. */
export const ORDERED_MARKER = String.raw`(?:\(${ORDERED_NUMERAL}\)|(?!${PAGE_NUMBER})${ORDERED_NUMERAL}[.)])`;

export class ListPatterns {
    static readonly HASH_LIST = /^(\s*)(\(#\)|#[.)])(\s+)/;
    static readonly FANCY_LIST = new RegExp(
        String.raw`^(\s*)(${ORDERED_MARKER})(\s+)`);
    static readonly EXAMPLE_LIST = new RegExp(
        String.raw`^(\s*)(\(@((?:${EXAMPLE_LABEL})?)\))(\s+)`, 'u');
    static readonly DEFINITION_MARKER = /^(\s*)([~:])(\s+)/;
    static readonly DEFINITION_INDENTED = /^( {4}|\t)/;
    static readonly DEFINITION_TERM_PATTERN = /^([^\n:~]+)$/;
    static readonly FOOTNOTE_DEFINITION = /^\[\^([^\]]+)\]:\s*(.*)$/;
    static readonly FOOTNOTE_CONTINUATION = /^( {4,}|\t+)(.*)$/;
    static readonly FOOTNOTE_REFERENCE = /\[\^([^\]]+)\]/g;
    static readonly NUMBERED_LIST = /^(\s*)([0-9]+[.)])/;
    static readonly UNORDERED_LIST = /^(\s*)[-*+]\s+/;

    // Character type patterns for fancy list parsing
    static readonly ROMAN_UPPER = /^[IVXLCDM]+$/;
    static readonly ROMAN_LOWER = /^[ivxlcdm]+$/;
    static readonly ALPHA_UPPER = /^[A-Z]+$/;
    static readonly ALPHA_LOWER = /^[a-z]+$/;
    static readonly DECIMAL = /^[0-9]+$/;

    static readonly CODE_BLOCK_FENCE = /^(```|~~~).*$/gm;
    static readonly NUMBERED_LIST_WITH_SPACE = /^\s*\d+[.)]\s/;
    static readonly DEFINITION_MARKER_ONLY = /^[~:]$/;

    // Complex list patterns for autocompletion
    static readonly UNORDERED_LIST_MARKER_WITH_SPACE = /^(\s*)([-+*])(\s+)/;

    // Indentation patterns
    static readonly INDENT_ONLY = /^(\s*)/;

    // Text formatting patterns
    static readonly BOLD_TEXT = /^\*\*(.+)\*\*$/;
    static readonly UNDERLINE_SPAN = /^<span class="underline">(.+)<\/span>$/;

    // Escaped space pattern
    static readonly ESCAPED_SPACE = /\\[ ]/g;

    // Heading patterns
    static readonly HEADING = /^#{1,6}\s+/;

    // Superscript and subscript patterns
    // Matches ^text^ for superscript and ~text~ for subscript
    // Text can contain escaped spaces (\ ) but not unescaped spaces
    static readonly SUPERSCRIPT = /\^([^\s^\x60]|\\[ ])+?\^/g;
    static readonly SUBSCRIPT = /(?<!~)~([^\s~\x60]|\\[ ])+?~(?!~)/g;

    /**
     * Superscripts and subscripts in the source, where a backslash keeps any character from being
     * syntax. Dollars and backticks are excluded, so that math like $R^{+}_{xy}$ and code stay as
     * they are, and brackets because of footnotes like [^1].
     */
    static readonly SUPERSCRIPT_INLINE =
        /\^(?:\\[^\p{L}\p{N}\n]|\\(?=[\p{L}\p{N}])|[^^\s$\x5B\x5D\x60\\])+?\^/gu;
    static readonly SUBSCRIPT_INLINE =
        /(?<!~)~(?:\\[^\p{L}\p{N}\n]|\\(?=[\p{L}\p{N}])|[^~\s$\x5B\x5D\x60\\])+?~(?!~)/gu;

    // Custom label list patterns for More Extended Syntax
    // Matches {::LABEL} at start of line with required space after
    // Now supports placeholders like {::P(#first)} or pure placeholders like {::(#name)}
    static readonly CUSTOM_LABEL_LIST = /^(\s*)(\{::([^}]+)\})(\s+)/;
    // Reference to custom label anywhere in text
    static readonly CUSTOM_LABEL_REFERENCE = /\{::([^}]+)\}/g;
    // Placeholder pattern for auto-numbering
    static readonly PLACEHOLDER_PATTERN = /\(#([^)]+)\)/g;
    // Pure expression pattern for validation
    static readonly PURE_EXPRESSION_PATTERN = /^[A-Za-z]?[\s+\-*/,()'\d]*$/;
    // Trailing digits pattern for custom label processing
    static readonly TRAILING_DIGITS = /\d+$/;

    // Additional inline patterns
    static readonly TRAILING_QUOTES = /'+$/;
    static readonly BACKSLASH_ESCAPE = /\\/g;
    static readonly WHITESPACE_CLEANUP = /\s+/g;
    static readonly PLACEHOLDER_LETTER_PATTERN = /\(#([a-z])\)/g;

    /**
     * Test if a line matches a hash list pattern.
     */
    static isHashList(line: string): RegExpMatchArray | null {
        return line.match(this.HASH_LIST);
    }

    /**
     * Test if a line matches a fancy list pattern.
     */
    static isFancyList(line: string): RegExpMatchArray | null {
        const match = line.match(this.FANCY_LIST);
        // Exclude regular numbered lists
        if (match && !line.match(this.NUMBERED_LIST)) {
            return match;
        }
        return null;
    }

    /**
     * Test if a line matches an example list pattern.
     */
    static isExampleList(line: string): RegExpMatchArray | null {
        return line.match(this.EXAMPLE_LIST);
    }

    /**
     * Test if a line matches a definition marker pattern.
     */
    static isDefinitionMarker(line: string): RegExpMatchArray | null {
        return line.match(this.DEFINITION_MARKER);
    }

    /**
     * Test if a line is indented (for definition list content).
     */
    static isIndentedContent(line: string): boolean {
        return this.DEFINITION_INDENTED.test(line);
    }

    /**
     * Find all superscripts in a text.
     */
    static findSuperscripts(text: string): RegExpMatchArray[] {
        const matches: RegExpMatchArray[] = [];
        const regex = new RegExp(this.SUPERSCRIPT.source, 'g');
        let match;
        while ((match = regex.exec(text)) !== null) {
            matches.push(match);
        }
        return matches;
    }

    /**
     * Find all subscripts in a text.
     */
    static findSubscripts(text: string): RegExpMatchArray[] {
        const matches: RegExpMatchArray[] = [];
        const regex = new RegExp(this.SUBSCRIPT.source, 'g');
        let match;
        while ((match = regex.exec(text)) !== null) {
            matches.push(match);
        }
        return matches;
    }

    /**
     * Test if a line matches a custom label list pattern.
     */
    static isCustomLabelList(line: string): RegExpMatchArray | null {
        return line.match(this.CUSTOM_LABEL_LIST);
    }

    /**
     * Find all custom label references in a text.
     */
    static findCustomLabelReferences(text: string): RegExpMatchArray[] {
        return [...getClosedText(text, '}').matchAll(this.CUSTOM_LABEL_REFERENCE)];
    }

    /**
     * Replace all custom label references in a text.
     */
    static replaceCustomLabelReferences(
        text: string,
        replace: (match: string, label: string) => string
    ): string {
        const closed = getClosedText(text, '}');
        return closed.replace(this.CUSTOM_LABEL_REFERENCE, replace) + text.slice(closed.length);
    }

    /**
     * Find all footnote references in a text.
     */
    static findFootnoteReferences(text: string): RegExpMatchArray[] {
        return [...getClosedText(text, ']').matchAll(this.FOOTNOTE_REFERENCE)];
    }

    /**
     * Test if a line is a heading.
     */
    static isHeading(line: string): boolean {
        return this.HEADING.test(line);
    }

    /**
     * Remove trailing quotes from text.
     */
    static removeTrailingQuotes(text: string): string {
        return text.replace(this.TRAILING_QUOTES, '');
    }

    /**
     * Clean up whitespace and formatting in mathematical expressions.
     */
    static cleanMathExpression(text: string): string {
        return text.replace(this.BACKSLASH_ESCAPE, '').replace(this.WHITESPACE_CLEANUP, ' ').trim();
    }

    /**
     * Replace placeholder letters with values.
     */
    static replacePlaceholderLetters(label: string, replaceFn: (match: string, letter: string) => string): string {
        return label.replace(this.PLACEHOLDER_LETTER_PATTERN, replaceFn);
    }

    /**
     * Get indent from a line.
     */
    static getIndent(line: string): string {
        const match = line.match(this.INDENT_ONLY);
        return match ? match[1] : '';
    }

    /**
     * Replace escaped spaces with regular spaces.
     */
    static unescapeSpaces(text: string): string {
        return text.replace(this.ESCAPED_SPACE, ' ');
    }
}

/**
 * Get the text up to its last closing character. No opening after it has an end, and to
 * search for one from each of them takes long in a corrupted text with thousands.
 */
function getClosedText(text: string, closing: string): string {
    return text.slice(0, text.lastIndexOf(closing) + 1);
}
