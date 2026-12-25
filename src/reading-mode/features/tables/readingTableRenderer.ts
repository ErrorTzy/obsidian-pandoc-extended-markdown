import { App, Component, MarkdownRenderer, getLinkpath } from 'obsidian';

import type { DocumentTable } from '../../../shared/tables/documentTables';
import type { NumberedExample } from '../../../shared/utils/exampleNumbers';
import type { ReadingModeContext } from '../../pipeline/types';
import type { RenderedNotes } from './renderedNotes';
import type {
    ContainedDefinitions,
    ContainedDiv,
    ContainedList,
    SourceBlock,
    SourcePart,
    SourceRange
} from './sourceBlocks';
import type { TableSource } from './tableSource';

import { CSS_CLASSES } from '../../../core/constants';

import { createDefinitionListElement } from '../../../shared/rendering/definitionListElement';
import { createFencedDivElement } from '../../../shared/rendering/fencedDivElement';
import { keepLeadingRule } from '../../../shared/rendering/fragmentStart';
import { TableContentRenderer } from '../../../shared/rendering/tableContentRenderer';
import { getUsedLinkDefinitions } from '../../../shared/tables/documentTables';
import { replaceNoteReferences } from '../../../shared/tables/noteReferences';
import { markEscapedBlocks } from '../../../shared/textStyles/escapedText';
import { parseTaskCheckboxPrefix } from '../../../shared/utils/listContext';
import { createInternalFragmentTarget } from '../../utils/internalFragment';
import { LineBreaks } from '../definition-lists/lineBreaks';
import { rememberExample, showExampleNumber } from '../example-lists/exampleItems';
import { SourceNumbering, readDocumentExamples } from '../example-lists/exampleNumbering';
import { createExtendedList } from '../extended-lists/listElement';
import { RenderedTaskItem, appendExtendedListItemContent } from '../extended-lists/taskListItem';
import { readSourceDivs } from '../fenced-divs/sourceDivs';
import { styleContentOfSource } from '../text-styles/textStyles';
import { processFragmentMarkers } from '../unordered-lists/markerPreviews';
import { createTableCellProcessor, createTextProcessor } from './cellProcessor';
import { completeListItems, readSourceItems } from './listItems';
import { createPlaceholderSource, findPlaceholder } from './placeholderSource';
import { createFragmentSource } from './tableSource';

/** Content which is empty at first, so that its height is only known later. */
const LATE_CONTENT = '.internal-embed, .math, pre > code[class]';

/** Renders the blocks of one source text for reading mode. */
export class ReadingTableRenderer {
    private readonly pending: Array<() => Promise<unknown>> = [];

    constructor(
        private readonly context: ReadingModeContext,
        private readonly source: TableSource,
        private readonly component: Component,
        private readonly notes: RenderedNotes,
        /** The first line of the section which shows the blocks, if they are in one. */
        private readonly sectionStart?: number
    ) {}

    renderBlock({ content }: SourceBlock): HTMLElement {
        if ('table' in content) {
            return this.renderTable(content.table);
        }
        if ('list' in content) {
            return this.renderList(content.list);
        }
        return 'div' in content
            ? this.renderDiv(content.div)
            : this.renderDefinitions(content.definitions);
    }

    private renderDefinitions({ items }: ContainedDefinitions): HTMLElement {
        return createDefinitionListElement(
            items,
            (element, term) => this.renderPart(term, content => {
                unwrapPlainParagraphs(content, [true]);
                element.append(content);
            }),
            (element, { body, plainParagraphs }) => this.renderPart(body, content => {
                unwrapPlainParagraphs(content, plainParagraphs);
                element.append(content);
            }, new LineBreaks(body.text))
        );
    }

    private renderDiv({ body, startLine }: ContainedDiv): HTMLElement {
        const div = readSourceDivs(this.source.documentText, this.context.config).contained.get(startLine);
        const { block, content } = createFencedDivElement(
            div?.attributes.id,
            div?.attributes.classes ?? [],
            (div?.depth ?? 0) + 1,
            div?.title,
            div?.reference.blockTitleText
        );
        this.renderPart(body, rendered => content.append(rendered));
        return block;
    }

    private renderList({ items, ...style }: ContainedList): HTMLElement {
        const list = createExtendedList(style);
        const examples = readDocumentExamples(this.source.documentText, this.context.config);
        items.forEach(({ body, plainParagraphs }) => {
            const item = document.createElement('li');
            list.append(item);
            const example = style.type === 'example' ? examples.getAt(body.firstLine) : null;
            if (example) {
                item.classList.add(CSS_CLASSES.EXAMPLE_ITEM);
                showExampleNumber(item, example.number);
                rememberExample(
                    item,
                    { label: example.label, text: example.content, line: example.line },
                    this.sectionStart === undefined ? null : { lineStart: this.sectionStart }
                );
            }
            const task = readTask(body, this.sectionStart);
            this.renderPart(task.body, content => {
                unwrapPlainParagraphs(content, plainParagraphs);
                appendExtendedListItemContent(item, task, content);
            });
        });
        return list;
    }

    /** Render lines which Obsidian has not rendered as they are, along with the blocks in them. */
    private renderPart(
        part: SourcePart,
        place: (content: DocumentFragment) => void,
        lineBreaks?: LineBreaks
    ): void {
        const renderer = new ReadingTableRenderer(
            this.context,
            createFragmentSource(part, this.source, this.context.config),
            this.component,
            this.notes,
            this.sectionStart
        );
        renderer.renderAll(place, lineBreaks);
        this.pending.push(() => renderer.whenRendered());
    }

    /**
     * Render all lines of the source with the blocks in them, and do for them what the pipeline
     * does for a section. Without line breaks to keep, all lines are shown as Obsidian does it.
     */
    renderAll(place: (content: DocumentFragment) => void, lineBreaks?: LineBreaks): void {
        const { config } = this.context;
        const { blocks, lines, options } = this.source;
        const text = lineBreaks?.markIn(this.source.text) ?? this.source.text;
        const { content, loaded } = this.renderSurroundings(
            { lineStart: 0, lineEnd: lines.length - 1 }, blocks, lineBreaks);
        const showContent = (): void => {
            markEscapedBlocks(content, text, options);
            completeListItems(content, readSourceItems(this.source), this.sectionStart);
            createTextProcessor(this.context)(content);
            processFragmentMarkers(content, text, config);
            styleContentOfSource(content, text, config);
            lineBreaks?.restoreIn(content);
            this.insertBlocks(content, blocks);
            const fragment = document.createDocumentFragment();
            fragment.append(...Array.from(content.childNodes));
            place(fragment);
        };
        if (content.hasChildNodes() || text.trim() === '') {
            showContent();
        } else {
            this.pending.push(() => loaded.then(showContent));
        }
    }

    /**
     * Render source lines along with the blocks around their tables. The tables are
     * inserted by `insertBlocks`, so that their cells are not processed twice.
     */
    renderSurroundings(range: SourceRange, blocks: readonly SourceBlock[], lineBreaks?: LineBreaks): {
        content: HTMLElement;
        loaded: Promise<void>;
    } {
        const { document: { linkDefinitions, noteLabels } } = this.source;
        const unmarked = createPlaceholderSource(this.source.lines, range, blocks);
        const placeholders = lineBreaks?.markIn(unmarked) ?? unmarked;
        const markdown = [
            replaceNoteReferences(placeholders, noteLabels, label => this.notes.render(label, 0)),
            ...getUsedLinkDefinitions(linkDefinitions, placeholders)
                .filter(definition => !placeholders.includes(definition))
        ].join('\n\n');
        const { text, documentText } = this.source;
        const isNote = range.lineStart === 0 && text === documentText;
        const content = createInternalFragmentTarget();
        const loaded = MarkdownRenderer.render(
            this.context.app as App,
            // Only a note has properties.
            isNote ? markdown : keepLeadingRule(markdown),
            content,
            this.context.sourcePath,
            this.component
        );
        this.pending.push(() => loaded);
        return { content, loaded };
    }

    insertBlocks(root: HTMLElement, blocks: readonly SourceBlock[]): void {
        this.notes.restore(root);
        blocks.forEach((block, index) =>
            findPlaceholder(root, index)?.replaceWith(this.renderBlock(block)));
        this.markUnresolvedLinks(root);
    }

    async whenRendered(): Promise<void> {
        // Content which was loaded late can have blocks which are still to be rendered.
        while (this.pending.length > 0) {
            await Promise.all(this.pending.splice(0).map(wait => wait()));
        }
    }

    /** Wait for content which changes its height after Obsidian measured its section. */
    whenLateContentRendered(root: HTMLElement, blocks: readonly SourceBlock[]): Promise<void> | void {
        if (root.querySelector(LATE_CONTENT) ||
            blocks.some(({ content }) => !('table' in content))) {
            return this.whenRendered();
        }
    }

    private renderTable({ table, startLine, endLine }: DocumentTable): HTMLTableElement {
        const { lines, options, document: { linkDefinitions, noteLabels } } = this.source;
        const tableSource = lines.slice(startLine, endLine + 1).join('\n');
        const hasNotes = tableSource.includes('[^') || tableSource.includes('^[');
        const processCell = createTableCellProcessor(this.context, this.findExamples(startLine));
        const renderer = new TableContentRenderer(
            {
                app: this.context.app as App | undefined,
                sourcePath: this.context.sourcePath,
                options,
                linkDefinitions: getUsedLinkDefinitions(linkDefinitions, tableSource),
                noteLabels,
                precedingNotes: hasNotes
                    ? this.source.countPrecedingNotes(startLine)
                    : 0,
                transformText: text => text,
                divs: readSourceDivs(this.source.documentText, this.context.config)
                    .getInTable(this.source.firstLine + startLine)
            },
            this.component,
            () => undefined,
            () => true,
            {
                renderNote: this.notes.render,
                createTarget: createInternalFragmentTarget,
                finishContent: (element, source) => {
                    this.notes.restore(element);
                    processCell(element);
                    processFragmentMarkers(element, source, this.context.config);
                    styleContentOfSource(element, source, this.context.config);
                    this.markUnresolvedLinks(element);
                }
            }
        );
        const element = renderer.renderTable(table);
        element.classList.add(CSS_CLASSES.TABLE);
        this.pending.push(() => renderer.whenRendered());
        return element;
    }

    /** Get the examples in a table, unless they are those of an earlier version of the note. */
    private findExamples(startLine: number): NumberedExample[] | undefined {
        const { examples, config } = this.context;
        const { documentText, firstLine } = this.source;
        const document = readDocumentExamples(documentText, config);
        return examples instanceof SourceNumbering && examples.isOf(document)
            ? document.getInTable(firstLine + startLine)
            : undefined;
    }

    /** Obsidian only does this for the content of a section it has just rendered. */
    private markUnresolvedLinks(root: HTMLElement): void {
        const metadataCache = (this.context.app as App | undefined)?.metadataCache;
        root.querySelectorAll('a.internal-link').forEach(link => {
            const path = getLinkpath(link.getAttribute('data-href') ?? '');
            if (path && metadataCache) {
                link.classList.toggle('is-unresolved',
                    metadataCache.getFirstLinkpathDest(path, this.context.sourcePath) === null);
            }
        });
    }
}

/** Take the checkbox off the content of an item. Its line is relative to that of the section. */
function readTask(body: SourcePart, sectionStart = 0): RenderedTaskItem & { body: SourcePart } {
    const [firstLine, ...others] = body.text.split('\n');
    const checkbox = parseTaskCheckboxPrefix(' ', firstLine);
    return checkbox
        ? {
            taskState: checkbox.taskState,
            taskCharacter: checkbox.sourceCharacter,
            dataLine: body.firstLine - sectionStart,
            body: { ...body, text: [checkbox.content, ...others].join('\n') }
        }
        : { taskState: null, body };
}

/**
 * Obsidian renders text as a paragraph wherever it is on its own. Those next to each other stay
 * paragraphs, as their text would become one.
 */
function unwrapPlainParagraphs(content: DocumentFragment, isPlain: readonly boolean[]): void {
    const paragraphs = Array.from(content.children).filter(isParagraph);
    // Math and embeds are not always in a paragraph of their own.
    const isKnown = paragraphs.length === isPlain.length;
    paragraphs
        .filter((_, index) => isKnown ? isPlain[index] : isPlain.every(plain => plain))
        .filter(({ classList, previousElementSibling, nextElementSibling }) =>
            !classList.contains(CSS_CLASSES.CUSTOM_LABEL_ITEM) &&
            !isParagraph(previousElementSibling) && !isParagraph(nextElementSibling))
        .forEach(paragraph => paragraph.replaceWith(...Array.from(paragraph.childNodes)));
}

function isParagraph(element: Element | null): boolean {
    return element?.tagName === 'P';
}
