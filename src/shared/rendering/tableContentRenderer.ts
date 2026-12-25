import { App, Component, MarkdownRenderer } from 'obsidian';

import type { PandocBlockOptions } from '../tables/blockWalker';
import type { NestedBlock, PreparedTableContent } from '../tables/cellSource';
import type { PandocTable } from '../tables/types';
import type { TextStyle } from '../textStyles/textStyles';
import type { DocumentDiv } from '../utils/documentDivs';
import type { FragmentExamples } from './fragmentExamples';
import type { PandocTableContentRenderer } from './tableRenderer';

import { CSS_CLASSES } from '../../core/constants';

import { joinInlineLines, prepareBlockContent } from '../tables/cellSource';
import { replaceNoteReferences } from '../tables/noteReferences';
import { markEscapedBlocks, markEscapedText } from '../textStyles/escapedText';
import { renderBlockTextStyles, renderInlineTextStyles } from '../textStyles/textStyleMarkup';
import { trimOuterBlankLines } from '../utils/definitionListParser';
import { handleError } from '../utils/errorHandler';
import { createDefinitionListElement } from './definitionListElement';
import { createFencedDivElement } from './fencedDivElement';
import { keepLeadingRule } from './fragmentStart';
import { INLINE_START, isInlineParagraph } from './inlineParagraphs';
import { renderPandocTable } from './tableRenderer';

/** Text without any character which could start Markdown or plugin syntax. */
const PLAIN_TEXT = /^(?:[\p{L}\p{M}\p{N} ,.;?()'"%/+]|-(?!-)|:(?!\/))*$/u;
/**
 * May affect the paragraphs after it, or only loads later. Other inline content ends
 * with its paragraph.
 */
const AFFECTS_OTHER_CONTENT = /<(?!br>)|%%|\$|!\[|\[\^|\^\[|\n/;
/** Each call of Obsidian's renderer takes longer than the content of a cell. */
const MAX_BATCH_SIZE = 200;

/** Everything outside a table which affects how its content renders. */
export interface TableRenderContext {
    app: App | undefined;
    sourcePath: string;
    options: PandocBlockOptions;
    linkDefinitions: string[];
    noteLabels: ReadonlySet<string>;
    /** Number of footnote references before the table. */
    precedingNotes: number;
    transformText: (text: string) => string;
    /** The examples in the table, which are numbered along with those around it. */
    examples?: FragmentExamples;
    /** The fenced divs in the table in reading order, whose titles have numbers. */
    divs?: readonly DocumentDiv[];
    /** The styles to show for spans like `[text]{.underline}`, unless a hook does it. */
    textStyles?: readonly TextStyle[];
}

/** Adapts rendered content to the view which shows the table. */
export interface TableContentHooks {
    /** Markup for a footnote reference. The label of an inline note is null. */
    renderNote?: (label: string | null, number: number) => string;
    createTarget?: () => HTMLElement;
    /** Completes Markdown content after it was placed in its element. */
    finishContent?: (element: HTMLElement, source: string) => void;
}

/** An inline cell which is rendered along with others. */
interface BatchedCell {
    element: HTMLElement;
    content: PreparedTableContent;
    source: string;
}

/** Renders cell and caption Markdown through Obsidian's Markdown renderer. */
export class TableContentRenderer {
    private noteNumber: number;
    private divIndex = 0;
    private readonly pending: Promise<void>[] = [];
    /** Cells of the table which is being rendered, or null for a single cell. */
    private batch: BatchedCell[] | null = null;

    constructor(
        private readonly context: TableRenderContext,
        private readonly component: Component,
        private readonly onRendered: () => void,
        /** Whether nothing has replaced the content while it was being rendered. */
        private readonly isCurrent: () => boolean = () => true,
        private readonly hooks: TableContentHooks = {}
    ) {
        this.noteNumber = context.precedingNotes;
    }

    /** Render a table, whose content takes less time than that of single cells. */
    renderTable(table: PandocTable): HTMLTableElement {
        this.batch = [];
        const element = renderPandocTable(table, this.render);
        this.renderBatch();
        this.batch = null;
        return element;
    }

    /** Called in reading order, which numbers footnotes as Pandoc does. */
    readonly render: PandocTableContentRenderer = (target, { source, blocks, paragraphs }) => {
        const renderNote = this.hooks.renderNote ?? renderNoteNumber;
        const numbered = replaceNoteReferences(source, this.context.noteLabels, label =>
            renderNote(label, ++this.noteNumber));
        const markdown = this.renderTextStyles(numbered, blocks);
        const content = blocks
            ? prepareBlockContent(
                markdown,
                this.context.options,
                index => `<div class="${CSS_CLASSES.TABLE_NESTED}-${index}"></div>`,
                this.context.transformText
            )
            : {
                inline: true,
                markdown: joinInlineLines(markdown, this.context.transformText),
                nestedBlocks: []
            };
        const element = content.inline && paragraphs === 'keep'
            ? target.appendChild(document.createElement('p'))
            : target;

        if (content.inline && PLAIN_TEXT.test(content.markdown)) {
            element.textContent = content.markdown;
            return;
        }
        if (this.batch && content.inline && !AFFECTS_OTHER_CONTENT.test(content.markdown)) {
            this.batch.push({ element, content, source });
            if (this.batch.length >= MAX_BATCH_SIZE) {
                this.renderBatch();
            }
            return;
        }
        // The content of cells is also completed in reading order.
        this.renderBatch();
        this.pending.push(this.renderMarkdown(element, content, source, paragraphs === 'plain'));
    };

    private renderBatch(): void {
        const cells = this.batch?.splice(0) ?? [];
        if (cells.length > 0) {
            this.pending.push(this.renderInlineCells(cells));
        }
    }

    private renderTextStyles(source: string, blocks: boolean): string {
        const { options, textStyles = [] } = this.context;
        return blocks
            ? renderBlockTextStyles(source, options, textStyles)
            : renderInlineTextStyles(source, textStyles);
    }

    /** Resolves when all content which was passed to `render` is in place. */
    async whenRendered(): Promise<void> {
        // Rendering a cell can add the cells of a nested table.
        for (let index = 0; index < this.pending.length; index++) {
            await this.pending[index];
        }
    }

    private async renderInlineCells(cells: BatchedCell[]): Promise<void> {
        const markdown = cells.map(({ content }) => `${INLINE_START}${content.markdown}`);
        await this.renderContent(cells, markdown, target => {
            const paragraphs = Array.from(target.children);
            if (paragraphs.length !== cells.length || !paragraphs.every(isInlineParagraph)) {
                cells.forEach(({ element, content, source }) =>
                    this.pending.push(this.renderMarkdown(element, content, source)));
                return;
            }
            cells.forEach(({ element, source }, index) => {
                element.replaceChildren(...getInlineNodes(paragraphs[index]));
                markEscapedText(element, [source]);
                this.hooks.finishContent?.(element, source);
            });
        });
    }

    private async renderMarkdown(
        element: HTMLElement,
        content: PreparedTableContent,
        source: string,
        startsPlain = false
    ): Promise<void> {
        const nestedElements = content.nestedBlocks.map(block => this.renderNestedBlock(block));
        this.renderBatch();

        const markdown = content.inline ? `${INLINE_START}${content.markdown}` : content.markdown;
        await this.renderContent([{ element, content }], [markdown], target => {
            // Obsidian creates all elements at once, and only loads embeds and such later.
            nestedElements.forEach((nested, index) =>
                target.querySelector(`.${CSS_CLASSES.TABLE_NESTED}-${index}`)?.replaceWith(nested));
            element.replaceChildren(...getContentNodes(target, content.inline));
            if (content.inline) {
                markEscapedText(element, [source]);
            } else {
                markEscapedBlocks(element, source, this.context.options);
            }
            // A paragraph can become a list here.
            this.hooks.finishContent?.(element, source);
            if (startsPlain && element.firstElementChild?.nodeName === 'P') {
                unwrapElement(element.firstElementChild);
            }
        });
    }

    private renderNestedBlock(block: NestedBlock): HTMLElement {
        if (block.kind === 'table') {
            return renderPandocTable(block.table, this.render);
        }
        if (block.kind === 'definitions') {
            return createDefinitionListElement(
                block.items,
                (element, source) => this.render(element, { source, blocks: false }),
                (element, { lines, wrapParagraph }) => this.render(element, {
                    source: trimOuterBlankLines(lines).join('\n'),
                    blocks: true,
                    paragraphs: wrapParagraph ? 'keep' : 'plain'
                })
            );
        }
        const div = this.context.divs?.[this.divIndex++];
        const { block: element, content } = createFencedDivElement(
            div?.attributes.id,
            div?.attributes.classes ?? [],
            (div?.depth ?? 0) + 1,
            div?.title,
            div?.reference.blockTitleText
        );
        this.render(content, { source: block.body, blocks: true, paragraphs: 'keep' });
        return element;
    }

    /** Render the blocks of some cells, whose source is shown if that fails. */
    private async renderContent(
        cells: ReadonlyArray<Pick<BatchedCell, 'element' | 'content'>>,
        blocks: string[],
        show: (target: HTMLElement) => void
    ): Promise<void> {
        const { app, sourcePath, linkDefinitions } = this.context;
        const showSource = (): void => cells.forEach(({ element, content }) => {
            element.textContent = content.markdown;
        });
        if (!app) {
            showSource();
            return;
        }
        try {
            const target = this.hooks.createTarget?.() ?? document.createElement('div');
            const loaded = MarkdownRenderer.render(
                app, keepLeadingRule([...blocks, ...linkDefinitions].join('\n\n')), target, sourcePath, this.component);
            if (!target.hasChildNodes()) {
                await loaded;
            }
            if (!this.isCurrent()) {
                return;
            }
            show(target);
            await loaded;
        } catch (error) {
            showSource();
            handleError(error, 'Render table cell');
        }
        this.onRendered();
    }
}

/** Create a reference to a footnote, which only has a label or a number. */
export function renderNoteNumber(label: string | null, number: number | string): string {
    const removeMarkup = (text: string): string => text.replace(/["<>&]/g, '');
    const id = label === null ? '' : ` data-footnote-id="${removeMarkup(label)}"`;
    return `<sup class="footnote-ref ${CSS_CLASSES.TABLE_NOTE_REFERENCE}"${id}>${removeMarkup(String(number))}</sup>`;
}

function unwrapElement(element: Element): void {
    element.replaceWith(...Array.from(element.childNodes));
}

function getContentNodes(target: HTMLElement, inline: boolean): Node[] {
    const paragraph = target.querySelector(':scope > p');
    return inline && paragraph ? getInlineNodes(paragraph) : Array.from(target.childNodes);
}

/**
 * Get the content of a paragraph without the markup of `INLINE_START`. That stays in the
 * paragraph, because to remove a node takes long while Obsidian shows a large table.
 */
function getInlineNodes(paragraph: Element): Node[] {
    const nodes = Array.from(paragraph.childNodes);
    const start = nodes.findIndex(node => node.nodeName === 'SPAN' && !node.hasChildNodes());
    if (start >= 0) {
        nodes.splice(start, 1);
    }
    const [leading] = nodes;
    if (leading?.nodeType === Node.TEXT_NODE) {
        leading.textContent = leading.textContent?.trimStart() ?? '';
        return leading.textContent ? nodes : nodes.slice(1);
    }
    return nodes;
}
