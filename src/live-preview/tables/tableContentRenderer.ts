import { Component, MarkdownRenderer } from 'obsidian';

import type { PandocTableContentRenderer } from '../../shared/rendering/tableRenderer';
import type { PreparedTableContent } from '../../shared/tables/cellSource';
import type { TableRenderContext } from './tableRenderContext';

import { CSS_CLASSES } from '../../core/constants';

import { renderPandocTable } from '../../shared/rendering/tableRenderer';
import { joinInlineLines, prepareBlockContent } from '../../shared/tables/cellSource';
import { replaceNoteReferences } from '../../shared/tables/noteReferences';
import { handleError } from '../../shared/utils/errorHandler';

/** Text without any character which could start Markdown or plugin syntax. */
const PLAIN_TEXT = /^(?:[\p{L}\p{M}\p{N} ,.;?()'"%/+]|-(?!-)|:(?!\/))*$/u;
/** Starts a paragraph, so that list or heading markers in a cell stay literal. */
const INLINE_START = '<span></span> ';

/** Renders cell and caption Markdown through Obsidian's Markdown renderer. */
export class TableContentRenderer {
    private noteNumber: number;

    constructor(
        private readonly context: TableRenderContext,
        private readonly component: Component,
        private readonly onRendered: () => void,
        /** Whether nothing has replaced the content while it was being rendered. */
        private readonly isCurrent: () => boolean = () => true
    ) {
        this.noteNumber = context.precedingNotes;
    }

    /** Called in reading order, which numbers footnotes as Pandoc does. */
    readonly render: PandocTableContentRenderer = (element, { source, blocks }) => {
        const numbered = replaceNoteReferences(source, this.context.noteLabels, label =>
            `<sup class="footnote-ref ${CSS_CLASSES.TABLE_NOTE_REFERENCE}"${
                label === null ? '' : ` data-footnote-id="${label.replace(/["<>&]/g, '')}"`
            }>${++this.noteNumber}</sup>`);
        const content = blocks
            ? prepareBlockContent(
                numbered,
                this.context.options,
                index => `<div class="${CSS_CLASSES.TABLE_NESTED}-${index}"></div>`,
                this.context.transformText
            )
            : {
                inline: true,
                markdown: joinInlineLines(numbered, this.context.transformText),
                nestedTables: []
            };

        if (content.inline && PLAIN_TEXT.test(content.markdown)) {
            element.textContent = content.markdown;
            return;
        }
        void this.renderMarkdown(element, content);
    };

    private async renderMarkdown(
        element: HTMLElement,
        content: PreparedTableContent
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
            const target = document.createElement('div');
            await MarkdownRenderer.render(app, markdown, target, sourcePath, this.component);
            if (!this.isCurrent()) {
                return;
            }
            nestedElements.forEach((nested, index) =>
                target.querySelector(`.${CSS_CLASSES.TABLE_NESTED}-${index}`)?.replaceWith(nested));
            element.replaceChildren(...getContentNodes(target, content.inline));
        } catch (error) {
            element.textContent = content.markdown;
            handleError(error, 'Render table cell');
        }
        this.onRendered();
    }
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
