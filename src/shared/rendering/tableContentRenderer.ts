import { App, Component, MarkdownRenderer } from 'obsidian';

import type { PandocBlockOptions } from '../tables/blockWalker';
import type { PreparedTableContent } from '../tables/cellSource';
import type { TextStyle } from '../textStyles/textStyles';
import type { PandocTableContentRenderer } from './tableRenderer';

import { CSS_CLASSES } from '../../core/constants';

import { joinInlineLines, prepareBlockContent } from '../tables/cellSource';
import { replaceNoteReferences } from '../tables/noteReferences';
import { renderBlockTextStyles, renderInlineTextStyles } from '../textStyles/textStyleMarkup';
import { handleError } from '../utils/errorHandler';
import { renderPandocTable } from './tableRenderer';

/** Text without any character which could start Markdown or plugin syntax. */
const PLAIN_TEXT = /^(?:[\p{L}\p{M}\p{N} ,.;?()'"%/+]|-(?!-)|:(?!\/))*$/u;
/** Starts a paragraph, so that list or heading markers in a cell stay literal. */
const INLINE_START = '<span></span> ';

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

/** Renders cell and caption Markdown through Obsidian's Markdown renderer. */
export class TableContentRenderer {
    private noteNumber: number;
    private readonly pending: Promise<void>[] = [];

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

    /** Called in reading order, which numbers footnotes as Pandoc does. */
    readonly render: PandocTableContentRenderer = (element, { source, blocks }) => {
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
                nestedTables: []
            };

        if (content.inline && PLAIN_TEXT.test(content.markdown)) {
            element.textContent = content.markdown;
            return;
        }
        this.pending.push(this.renderMarkdown(element, content, source));
    };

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

    private async renderMarkdown(
        element: HTMLElement,
        content: PreparedTableContent,
        source: string
    ): Promise<void> {
        const { app, sourcePath, linkDefinitions } = this.context;
        if (!app) {
            element.textContent = content.markdown;
            return;
        }
        const markdown = [
            content.inline ? `${INLINE_START}${content.markdown}` : content.markdown,
            ...linkDefinitions
        ].join('\n\n');
        const nestedElements = content.nestedTables.map(table =>
            renderPandocTable(table, this.render));

        try {
            const target = this.hooks.createTarget?.() ?? document.createElement('div');
            const loaded = MarkdownRenderer.render(
                app, markdown, target, sourcePath, this.component);
            if (!target.hasChildNodes()) {
                await loaded;
            }
            if (!this.isCurrent()) {
                return;
            }
            // Obsidian creates all elements at once, and only loads embeds and such later.
            nestedElements.forEach((nested, index) =>
                target.querySelector(`.${CSS_CLASSES.TABLE_NESTED}-${index}`)?.replaceWith(nested));
            element.replaceChildren(...getContentNodes(target, content.inline));
            this.hooks.finishContent?.(element, source);
            await loaded;
        } catch (error) {
            element.textContent = content.markdown;
            handleError(error, 'Render table cell');
        }
        this.onRendered();
    }
}

export function renderNoteNumber(label: string | null, number: number): string {
    const id = label === null ? '' : ` data-footnote-id="${label.replace(/["<>&]/g, '')}"`;
    return `<sup class="footnote-ref ${CSS_CLASSES.TABLE_NOTE_REFERENCE}"${id}>${number}</sup>`;
}

function getContentNodes(target: HTMLElement, inline: boolean): Node[] {
    const paragraph = target.querySelector(':scope > p');
    if (!inline || !paragraph) {
        return Array.from(target.childNodes);
    }
    paragraph.querySelector(':scope > span:empty')?.remove();
    const leading = paragraph.firstChild;
    if (leading?.nodeType === Node.TEXT_NODE) {
        leading.textContent = leading.textContent?.trimStart() ?? '';
    }
    return Array.from(paragraph.childNodes);
}
