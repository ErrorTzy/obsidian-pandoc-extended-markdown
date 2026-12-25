/** Reads the text of rendered paragraphs and other blocks, which can be in many nodes each. */
import { CSS_CLASSES } from '../../core/constants';

export interface ContentPiece {
    /** A text node, or an element whose content is not read. */
    node: Text | Element;
    text: string;
    /** The renderer made this link of brackets, which are not in its text. */
    isLinkBracket?: boolean;
}

export interface InlineContentOptions {
    /** Whether the content of an element is not read, such as that of code. */
    isOpaque: (element: Element) => boolean;
    /** Whether the brackets which the source of a link has are a part of the text. */
    hasBrackets?: (element: Element) => boolean;
}

export const BLOCK_ELEMENTS =
    'p, div:not(.math), ul, ol, li, dl, dt, dd, blockquote, h1, h2, h3, h4, h5, h6, table, caption, tr, td, th, ' +
    'hr, section, details, summary, figure, figcaption';
export const LINK_ELEMENTS = 'a.internal-link, a.external-link';
/**
 * Elements whose text is not read as Markdown of the note. An embed shows that of another note, and
 * the title of a fenced div is an attribute, which Pandoc keeps as it is.
 */
export const OPAQUE_ELEMENTS =
    'code, pre, .math, mjx-container, svg, img, button, .footnote-ref, .internal-embed, ' +
    `.${CSS_CLASSES.FENCED_DIV_TITLE}`;
/** Stands for an opaque element in the text. */
export const OBJECT_REPLACEMENT = '\uFFFC';

/** Get the pieces of each run of inline content in an element, some of which can be empty. */
export function getInlineContent(
    element: Element,
    { isOpaque, hasBrackets = () => false }: InlineContentOptions
): ContentPiece[][] {
    let run: ContentPiece[] = [];
    const runs = [run];
    const startRun = (): void => {
        run = [];
        runs.push(run);
    };
    const visitChildren = (parent: Node): void => parent.childNodes.forEach(node => {
        if (isText(node)) {
            if (node.data !== '') {
                run.push({ node, text: node.data });
            }
        } else if (!isElement(node)) {
            return;
        } else if (isOpaque(node)) {
            run.push({ node, text: OBJECT_REPLACEMENT });
        } else if (node.matches(BLOCK_ELEMENTS)) {
            startRun();
            visitChildren(node);
            startRun();
        } else if (hasBrackets(node)) {
            run.push({ node, text: '[', isLinkBracket: true });
            visitChildren(node);
            run.push({ node, text: ']', isLinkBracket: true });
        } else {
            visitChildren(node);
        }
    });
    visitChildren(element);
    return runs;
}

export function isText(node: Node): node is Text {
    return node.nodeType === Node.TEXT_NODE;
}

export function isElement(node: Node): node is Element {
    return node.nodeType === Node.ELEMENT_NODE;
}
