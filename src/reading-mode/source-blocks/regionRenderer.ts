import { MarkdownRenderChild } from 'obsidian';

import type { PreviewSection } from './previewSection';
import type { SourceBlockRenderer } from './sourceBlockRenderer';
import type { BlockRegion } from './blockRegions';
import type { ParsedSource } from './parsedSource';

import { getUsedLinkDefinitions } from '../../shared/document/documentTables';
import { processElement } from '../pipeline/elementPipeline';
import { replaceContentNode, replaceSectionContent } from '../utils/sectionContent';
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
    constructor(
        private readonly findNoteReference: (label: string) => HTMLElement | null
    ) {}

    show(region: PreviewRegion, source: ParsedSource): Loading {
        const { sections, sharedSection, blocks } = region;
        const host = sections[sections.length - 1];
        const key = getRegionKey(region, source, host);
        if (host.rendered && isUpToDate(region, host, key)) {
            return;
        }

        const claims = sections.map(section => section.claim());
        sections.forEach(section => {
            section.isFresh = false;
            if (section !== host) {
                section.clear();
            }
        });
        const { lifetime } = claims[claims.length - 1];
        const component = lifetime.addChild(new MarkdownRenderChild(host.element));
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
        const [block] = blocks;
        if (!isStandaloneBlock(region, source.lines) || !isPlaced(block)) {
            host.clear();
            host.rendered = { key, component, block: null };
            host.setLayoutClass(claims[0].layoutClass);
            return this.showWithSurroundings(region, source, host, renderer);
        }
        const element = renderer.renderBlock(block);
        const previous = host.rendered;
        if (previous?.block && isPresent(host, previous.block)) {
            // A fence which a comment hides can have put it into a div without the rest of the section.
            replaceContentNode(previous.block, element);
            lifetime.removeChild(previous.component);
        } else {
            host.clear();
            replaceSectionContent(host.element, [element]);
        }
        host.rendered = { key, component, block: element };
        return renderer.whenLateContentRendered(element, blocks);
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
        // The others are empty, unless they were not part of the region when it was rendered.
        sections.every(({ isClaimed, isFresh, rendered }) => isClaimed && !isFresh &&
            (!rendered || rendered === host.rendered)) &&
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
