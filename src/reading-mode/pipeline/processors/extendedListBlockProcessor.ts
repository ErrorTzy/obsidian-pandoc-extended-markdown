import { CSS_CLASSES } from '../../../core/constants';
import { pluginStateManager } from '../../../core/state/pluginStateManager';
import { ListPatterns } from '../../../shared/patterns';
import { isInlineParagraph } from '../../../shared/rendering/inlineParagraphs';
import { startsWithEscapedMarker } from '../../../shared/textStyles/escapedText';
import { ProcessorConfig } from '../../../shared/types/processorConfig';
import { findPandocDefinitionListBlocks } from '../../../shared/utils/definitionListParser';
import { renderPandocDefinitionSource } from '../../features/definition-lists/sourceRenderer';
import { rememberExample } from '../../features/example-lists/exampleItems';
import { getExampleItem } from '../../features/extended-lists/exampleListMarker';
import { ReadingModeParser } from '../../features/extended-lists/lineParser';
import { ReadingModeRenderer } from '../../features/extended-lists/lineRenderer';
import {
    applySourceDefinitionBoundaries,
    getStandaloneDefinitionListSource,
    getTextNodesWithSourceDataLines,
    getTextWithLineBreaks,
    resolveCandidateSourceDataLines,
    shouldKeepSourceBackedDefinitionMarkerPlain
} from '../../features/extended-lists/sourceBackedCandidate';
import { getTextMarkerLines } from '../../features/extended-lists/sourceLists';
import { getDocumentListAnalysis } from '../../utils/documentAnalysis';
import { findTextCandidates } from '../../utils/domUtils';
import { isInEmbed } from '../../utils/sectionContent';
import { BlockDomProcessor, ReadingModeContext } from '../types';
import {
    tryRenderSemanticListParagraph
} from '../../features/extended-lists/semanticBlockRenderer';

export class ExtendedListBlockProcessor implements BlockDomProcessor {
    name = 'extended-list-blocks';
    phase = 'block' as const;
    priority = 120;

    private readonly parser = new ReadingModeParser();
    private readonly renderer = new ReadingModeRenderer();

    process(context: ReadingModeContext): void {
        if (context.shownSource !== undefined) {
            // The lists of a note without sections are rendered from its source.
            return;
        }
        const candidates = getCandidateTextContainers(context.element);
        // The source of a section tells which lines are lists.
        const elementsToProcess = context.sectionInfo
            ? candidates
            : candidates.filter(candidate => !startsWithEscapedMarker(candidate));
        const sourceText = context.sectionInfo?.text ?? '';
        const { candidateListLines } = getDocumentListAnalysis(sourceText, context.config);
        const textMarkerLines = getTextMarkerLines(sourceText, context.config);
        const sourceDataLines = resolveCandidateSourceDataLines(
            elementsToProcess,
            context,
            candidateListLines ?? new Set()
        );

        elementsToProcess.forEach(element => {
            if (shouldSkipElement(element, context.sourcePath)) {
                return;
            }

            const containsProcessableSyntax = getTextWithLineBreaks(element)
                .split('\n')
                .some(line => containsPandocSyntax(line, context.config));
            this.processElementTextNodes(
                element,
                context,
                sourceDataLines.get(element),
                textMarkerLines
            );
            if (containsProcessableSyntax) {
                pluginStateManager.markElementProcessed(element, 'pem-processed', true);
            }
        });
    }

    private processElementTextNodes(
        elem: Element,
        context: ReadingModeContext,
        elementDataLines: Array<number | undefined> | undefined,
        invalidListLines: Set<number>
    ): void {
        if (shouldKeepSourceBackedDefinitionMarkerPlain(elem, context)) {
            return;
        }

        if (context.config.enableDefinitionLists !== false &&
            elem.nodeName === 'P' &&
            this.processDefinitionListParagraph(elem, context)) {
            return;
        }

        if ((elem.nodeName === 'P' || elem.nodeName === 'LI') && this.processExtendedListParagraph(
            elem,
            context,
            elementDataLines,
            invalidListLines
        )) {
            return;
        }

        getTextNodesWithSourceDataLines(elem, elementDataLines).forEach(item => this.processTextNode(
            item.node,
            context,
            item.dataLines,
            invalidListLines
        ));
    }

    private processTextNode(
        node: Text,
        context: ReadingModeContext,
        dataLines: Array<number | undefined>,
        invalidListLines: Set<number>
    ): void {
        const parent = node.parentNode;
        if (!parent || parent.nodeName === 'CODE' || parent.nodeName === 'PRE') {
            return;
        }

        const text = node.textContent || '';
        if (!containsPandocSyntax(text, context.config)) {
            return;
        }

        const isInParagraph = parent.nodeName === 'P';
        const isAtParagraphStart = parent.firstChild === node;
        const lines = text.split('\n');
        const parsedLines = this.parser.parseLines(
            lines,
            isInParagraph,
            isAtParagraphStart,
            context.config,
            dataLines
        );

        applySourceDefinitionBoundaries(parsedLines, lines, context);

        parsedLines.forEach((parsedLine, index) => {
            if (isOrderedListSyntax(parsedLine.type) &&
                context.validationLines.length > 0 &&
                (parsedLine.dataLine === undefined ||
                    invalidListLines.has(parsedLine.dataLine))) {
                parsedLine.type = 'plain';
            }
            if (parsedLine.type === 'example' &&
                !context.examples.isExample(getExampleItem(parsedLine))) {
                parsedLine.type = 'plain';
            }
        });

        const numberProvider = (type: string, index: number): number => {
            const parsedLine = parsedLines[index];

            if (type === 'hash') {
                return pluginStateManager.incrementHashCounter(context.sourcePath);
            }

            if (type === 'example' && parsedLine.type === 'example') {
                return context.examples.takeNumber(getExampleItem(parsedLine));
            }

            return 0;
        };

        const newElements = this.renderer.renderLines(
            parsedLines,
            context.renderContext,
            numberProvider
        );

        const examples = parsedLines.filter(({ type }) => type === 'example');
        newElements
            .flatMap(element => 'dataset' in element && element.dataset.exampleNumber ? [element] : [])
            .forEach((element, index) =>
                rememberExample(element, getExampleItem(examples[index]), context.sectionInfo));

        if (newElements.length > 0) {
            newElements.forEach(element => parent.insertBefore(element, node));
            parent.removeChild(node);
        }
    }

    private processDefinitionListParagraph(
        elem: Element,
        context: ReadingModeContext
    ): boolean {
        const text = getTextWithLineBreaks(elem);
        const sourceText = getStandaloneDefinitionListSource(text, context);

        if (!sourceText.includes('\n') ||
            findPandocDefinitionListBlocks(sourceText, context.config).length === 0) {
            return false;
        }

        const rendered = renderPandocDefinitionSource(
            sourceText,
            context.renderContext,
            (target, content) => this.renderer.appendContent(target, content),
            context.config
        );

        if (sourceText !== text) {
            const section = elem.closest('.markdown-preview-section');
            if (section instanceof HTMLElement) {
                section.replaceChildren(...rendered);
                return true;
            }

            const blockContainer = elem.closest('.el-p');
            if (blockContainer) {
                blockContainer.replaceChildren(...rendered);
                return true;
            }
        }

        if (elem.parentNode) {
            elem.replaceWith(...rendered);
        } else {
            elem.replaceChildren(...rendered);
        }
        return true;
    }

    private processExtendedListParagraph(
        elem: Element,
        context: ReadingModeContext,
        sourceDataLines: Array<number | undefined> | undefined,
        invalidListLines: Set<number>
    ): boolean {
        // Obsidian has already established the semantics of a source-less LI.
        // Do not reinterpret literal text at its start as a new Pandoc list.
        if (elem.nodeName === 'LI' &&
            !sourceDataLines?.some(line => line !== undefined)) {
            return false;
        }

        const text = getTextWithLineBreaks(elem);
        return tryRenderSemanticListParagraph(
            elem,
            context,
            this.parser,
            text,
            sourceDataLines,
            invalidListLines
        ) !== false;
    }
}

function getCandidateTextContainers(element: HTMLElement): Element[] {
    // An embedded note is processed on its own, with its own examples.
    const hasEmbeds = element.querySelector('.internal-embed') !== null;
    const descendants = findTextCandidates(element, 'p, li')
        .filter(candidate => !isInlineParagraph(candidate) && (!hasEmbeds || !isInEmbed(candidate, element)));
    if (element.matches('p, li')) {
        return [element, ...descendants];
    }

    return descendants;
}

function shouldSkipElement(element: Element, sourcePath: string): boolean {
    return Boolean(
        element.closest('h1, h2, h3, h4, h5, h6') ||
        element.closest(`.${CSS_CLASSES.PANDOC_INVALID_NATIVE_LIST}`) ||
        pluginStateManager.isElementProcessed(element, 'pem-processed', sourcePath)
    );
}

function containsPandocSyntax(text: string, config?: ProcessorConfig): boolean {
    const hasBasicSyntax = (config?.enableHashAutoNumber !== false && !!ListPatterns.isHashList(text)) ||
        (config?.enableFancyLists !== false && !!ListPatterns.isFancyList(text)) ||
        (config?.enableExampleLists !== false && !!ListPatterns.isExampleList(text)) ||
        (config?.enableDefinitionLists !== false && !!ListPatterns.isDefinitionMarker(text)) ||
        (config?.enableExampleLists !== false && text.includes('(@'));

    const hasCustomLabelSyntax = config?.enableCustomLabelLists &&
        (ListPatterns.isCustomLabelList(text) ||
            ListPatterns.findCustomLabelReferences(text).length > 0);

    return hasBasicSyntax || Boolean(hasCustomLabelSyntax);
}

function isOrderedListSyntax(type: string): boolean {
    return type === 'hash' || type === 'fancy' || type === 'example';
}
