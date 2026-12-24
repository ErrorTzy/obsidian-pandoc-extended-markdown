import { App, Component, MarkdownRenderer, getLinkpath } from 'obsidian';

import type { DocumentTable } from '../../../shared/tables/documentTables';
import type { PandocTable } from '../../../shared/tables/types';
import type { NumberedExample } from '../../../shared/utils/exampleNumbers';
import type { ReadingModeContext } from '../../pipeline/types';
import type { RenderedNotes } from './renderedNotes';
import type { SourceRange } from './tableRegions';
import type { TableBlock, TableSource } from './tableSource';

import { CSS_CLASSES } from '../../../core/constants';

import { TableContentRenderer } from '../../../shared/rendering/tableContentRenderer';
import { getUsedLinkDefinitions } from '../../../shared/tables/documentTables';
import { replaceNoteReferences } from '../../../shared/tables/noteReferences';
import { createInternalFragmentTarget } from '../../utils/internalFragment';
import { PandocDefinitionListBlock } from '../definition-lists/sourceParser';
import { SourceNumbering, readDocumentExamples } from '../example-lists/exampleNumbering';
import { styleContentOfSource } from '../text-styles/textStyles';
import { processFragmentMarkers } from '../unordered-lists/markerPreviews';
import { CellProcessor, createTableCellProcessor } from './cellProcessor';
import { createPlaceholderSource, findPlaceholder } from './placeholderSource';

type DefinitionRenderer = (block: PandocDefinitionListBlock) => Promise<HTMLElement | null>;

/** Content which is empty at first, so that its height is only known later. */
const LATE_CONTENT = '.internal-embed, .math, pre > code[class]';

/** Renders the tables of one source text for reading mode. */
export class ReadingTableRenderer {
    /** Processes the syntax of this plugin in content which is not part of the pipeline. */
    readonly processContent: CellProcessor;
    private readonly pending: Array<() => Promise<unknown>> = [];

    constructor(
        private readonly context: ReadingModeContext,
        private readonly source: TableSource,
        private readonly component: Component,
        private readonly notes: RenderedNotes,
        /** Only given for whole documents, see `createDocumentRenderer`. */
        private readonly renderDefinitions?: DefinitionRenderer
    ) {
        this.processContent = createTableCellProcessor(context);
    }

    renderBlock({ content }: TableBlock): HTMLElement {
        if ('table' in content) {
            return this.renderTable(content.table);
        }
        const target = document.createElement('div');
        const rendered = this.renderDefinitions?.(content.definitions).then(list => {
            if (list) {
                this.processContent(list);
                target.replaceWith(list);
            }
        });
        this.pending.push(() => rendered ?? Promise.resolve());
        return target;
    }

    /**
     * Render source lines along with the blocks around their tables. The tables are
     * inserted by `insertBlocks`, so that their cells are not processed twice.
     */
    renderSurroundings(range: SourceRange, blocks: readonly TableBlock[]): {
        content: HTMLElement;
        loaded: Promise<void>;
    } {
        const { document: { linkDefinitions, noteLabels } } = this.source;
        const placeholders = createPlaceholderSource(this.source.lines, range, blocks);
        const markdown = [
            replaceNoteReferences(placeholders, noteLabels, label => this.notes.render(label, 0)),
            ...getUsedLinkDefinitions(linkDefinitions, placeholders)
                .filter(definition => !placeholders.includes(definition))
        ].join('\n\n');
        const content = createInternalFragmentTarget();
        const loaded = MarkdownRenderer.render(
            this.context.app as App,
            markdown,
            content,
            this.context.sourcePath,
            this.component
        );
        this.pending.push(() => loaded);
        return { content, loaded };
    }

    insertBlocks(root: HTMLElement, blocks: readonly TableBlock[]): void {
        this.notes.restore(root);
        blocks.forEach((block, index) =>
            findPlaceholder(root, index)?.replaceWith(this.renderBlock(block)));
        this.markUnresolvedLinks(root);
    }

    async whenRendered(): Promise<void> {
        await Promise.all(this.pending.map(wait => wait()));
    }

    /** Wait for content which changes its height after Obsidian measured its section. */
    whenLateContentRendered(root: HTMLElement, blocks: readonly TableBlock[]): Promise<void> | void {
        if (root.querySelector(LATE_CONTENT) ||
            blocks.some(({ content }) => 'definitions' in content)) {
            return this.whenRendered();
        }
    }

    private renderTable({ table }: DocumentTable): HTMLTableElement {
        const { lines, options, document: { linkDefinitions, noteLabels } } = this.source;
        const tableSource = lines.slice(table.startLine, table.endLine + 1).join('\n');
        const hasNotes = tableSource.includes('[^') || tableSource.includes('^[');
        const processCell = createTableCellProcessor(this.context, this.findExamples(table));
        const renderer = new TableContentRenderer(
            {
                app: this.context.app as App | undefined,
                sourcePath: this.context.sourcePath,
                options,
                linkDefinitions: getUsedLinkDefinitions(linkDefinitions, tableSource),
                noteLabels,
                precedingNotes: hasNotes
                    ? this.source.countPrecedingNotes(table.startLine)
                    : 0,
                transformText: text => text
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

    /** Get the examples in a table, unless its lines are those of a fragment. */
    private findExamples({ startLine }: PandocTable): NumberedExample[] | undefined {
        const { examples, config } = this.context;
        const document = readDocumentExamples(this.source.text, config);
        return examples instanceof SourceNumbering && examples.isOf(document)
            ? document.getInTable(startLine)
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
