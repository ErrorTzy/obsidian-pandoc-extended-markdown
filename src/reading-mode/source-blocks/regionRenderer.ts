import { MarkdownRenderChild } from 'obsidian';

import type { PreviewSection, RenderedRegion } from './previewSection';
import type { SourceBlockRenderer } from './sourceBlockRenderer';
import type { BlockRegion } from './blockRegions';
import type { ParsedSource } from './parsedSource';

import { getUsedLinkDefinitions } from '../../shared/document/documentTables';
import { processElement } from '../pipeline/elementPipeline';
import { replaceSectionContent } from '../utils/sectionContent';
import { readSourceDivs } from '../features/fenced-divs/sourceDivs';
import { createDocumentRenderer } from './documentRenderer';
import { RenderedListItem, completeListItems, getRenderedItems, readSourceItems } from './renderedListItems';
import { RenderedNotes } from './renderedNotes';
import { getPlacedBlocks, isPlaced } from './sourceBlocks';
import { isStandaloneBlock } from './blockRegions';

/** A promise if some content is loaded later, which changes the height of a section. */
export type Loading = Promise<void> | void;

type PreviewRegion = BlockRegion<PreviewSection>;

/** Renders regions into the last of their sections, and empties the others. */
export class RegionRenderer {
    /** Blocks in a fenced div whose section is gone, until their successor is known. */
    private displaced: RenderedRegion[] = [];

    constructor(
        private readonly findNoteReference: (label: string) => HTMLElement | null
    ) {}

    show(region: PreviewRegion, source: ParsedSource): Loading {
        const { sections, sharedSection, blocks, lineStart } = region;
        const host = sections[sections.length - 1];
        const key = getRegionKey(region, source, host);
        if (host.rendered && isUpToDate(region, host, key)) {
            host.rendered.startLine = lineStart;
            return;
        }

        const claims = sections.map(section => section.claim());
        sections.forEach(section => {
            this.discard(section);
            section.isFresh = false;
        });
        const component = claims[claims.length - 1].lifetime
            .addChild(new MarkdownRenderChild(host.element));
        const renderer = createDocumentRenderer(
            host.context,
            source,
            component,
            new RenderedNotes(
                [...sharedSection?.claim().nodes ?? [], ...claims.flatMap(({ nodes }) => nodes)],
                this.findNoteReference
            ),
            host.lineStart
        );
        host.rendered = { key, component, startLine: lineStart, block: null };
        const [block] = blocks;
        if (!isStandaloneBlock(region, source.lines) || !isPlaced(block)) {
            host.setLayoutClass(claims[0].layoutClass);
            return this.showWithSurroundings(region, source, host, renderer);
        }
        const element = renderer.renderBlock(block);
        host.rendered.block = element;
        this.placeBlock(host, element, lineStart);
        return renderer.whenLateContentRendered(element, blocks);
    }

    /** Remove what a section shows. */
    discard(section: PreviewSection): void {
        this.keepMovedBlock(section);
        section.clear();
    }

    /** Leave a block where a fenced div put it, so that the next version can replace it. */
    keepMovedBlock({ movedRegion }: PreviewSection): boolean {
        if (movedRegion) {
            this.displaced.push(movedRegion);
        }
        return movedRegion !== null;
    }

    /** Remove blocks which have no successor, once all regions are shown. */
    removeDisplacedBlocks(): void {
        this.displaced.forEach(({ block }) => block?.remove());
        this.displaced = [];
    }

    /** Render the list, quote, or text around blocks again along with them. */
    private showWithSurroundings(
        region: PreviewRegion,
        source: ParsedSource,
        host: PreviewSection,
        renderer: SourceBlockRenderer
    ): Loading {
        const { lineStart, lineEnd } = region;
        const blocks = getPlacedBlocks(region.blocks);
        const { rendered } = host;
        const { content, loaded } = renderer.renderSurroundings({ lineStart, lineEnd }, blocks);
        const showContent = (): Loading => {
            if (host.rendered !== rendered) {
                return;
            }
            completeListItems(content, getRegionListItems(region, source), host.lineStart);
            host.element.replaceChildren(...Array.from(content.childNodes));
            processElement(host.context, { text: source.documentText, lineStart, lineEnd });
            renderer.insertBlocks(host.element, blocks);
            return renderer.whenLateContentRendered(host.element, blocks);
        };
        return content.hasChildNodes()
            ? showContent()
            : loaded.then(showContent, () => region.sections.forEach(section => section.restore()));
    }

    /** Put a block where its previous version is, which may be in a fenced div. */
    private placeBlock(host: PreviewSection, block: HTMLElement, startLine: number): void {
        const previous = this.displaced.find(rendered => rendered.startLine === startLine);
        if (previous?.block && isPresent(host, previous.block)) {
            previous.block.replaceWith(block);
            this.displaced = this.displaced.filter(rendered => rendered !== previous);
        } else {
            replaceSectionContent(host.element, [block]);
        }
    }
}

/** Everything which the rendering of a region depends on, except for its position. */
function getRegionKey(
    { blocks, lineStart, lineEnd }: PreviewRegion,
    source: ParsedSource,
    host: PreviewSection
): string {
    const { config } = host.context;
    const { contained } = readSourceDivs(source.documentText, config);
    const lines = source.lines.slice(lineStart, lineEnd + 1);
    const { linkDefinitions } = source.document;
    return JSON.stringify([
        lines,
        // The number of a div depends on those before it.
        contained.size === 0 ? [] : lines.flatMap((_, index) =>
            contained.get(lineStart + index)?.reference.blockTitleText ?? []),
        // As does that of a list with other items before it.
        blocks.map(({ content, ...block }) =>
            [block.lineStart - lineStart, block.lineEnd - lineStart, 'list' in content ? content.list.start : 0]),
        getUsedLinkDefinitions(linkDefinitions, lines.join('\n')),
        config
    ]);
}

function isUpToDate({ sections }: PreviewRegion, host: PreviewSection, key: string): boolean {
    return host.rendered?.key === key &&
        !sections.some(({ isFresh }) => isFresh) &&
        (!host.rendered.block || isPresent(host, host.rendered.block));
}

/** Obsidian only has to search its sections for a block which a fenced div has moved. */
function isPresent({ context, element }: PreviewSection, node: HTMLElement): boolean {
    return element.contains(node) || context.postProcessorContext.getSectionInfo(node) !== null;
}

/** List items outside of blocks, whose lines Obsidian may have taken for lists too. */
function getRegionListItems(region: PreviewRegion, source: ParsedSource): RenderedListItem[] {
    const { blocks, sections } = region;
    // The items which Obsidian rendered are not those of other lines.
    return !blocks.every(isPlaced) ? readSourceItems(source, region) : sections
        .flatMap(section => getRenderedItems(section.originalNodes, section.lineStart))
        .filter(({ line }) => !blocks.some(({ lineStart, lineEnd }) =>
            line > lineStart && line <= lineEnd));
}
