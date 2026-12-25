import { setTooltip } from 'obsidian';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import { pluginStateManager } from '../../../core/state/pluginStateManager';
import { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import { ProcessorConfig } from '../../../shared/types/processorConfig';
import { DocumentLabels } from '../../../shared/utils/documentLabels';
import { processInlineTextNodes } from '../../pipeline/inline/textReplacementEngine';
import {
    FencedDivReferenceInlineProcessor,
    showFencedDivReference
} from '../../pipeline/inline/fencedDivReferenceInlineProcessor';
import { ReadingModeContext } from '../../pipeline/types';
import { isInEmbed } from '../../utils/sectionContent';
import { RenderedNumbering } from '../example-lists/exampleNumbering';
import {
    createFencedDivReference,
    createFencedDivTypeCounters
} from '../../../shared/utils/fencedDivReferenceMetadata';

/** The references of citations, and other text which replaces a part of them. */
const CITATION_SELECTOR = [CSS_CLASSES.FENCED_DIV_REFERENCE, CSS_CLASSES.FENCED_DIV_CITATION_TEXT]
    .map(name => `.${name}`)
    .join(', ');

export function hydrateRenderedFencedDivLabels(
    element: HTMLElement,
    labels: Map<string, FencedDivReference>
): void {
    const blocks = Array.from(element.querySelectorAll<HTMLElement>('.pem-fenced-div[data-pandoc-div-id]'));
    const typeCounters = createFencedDivTypeCounters(labels.values());
    for (const block of blocks) {
        const label = block.dataset.pandocDivId;
        if (!label) {
            continue;
        }

        const existing = labels.get(label);
        if (existing) {
            ensureFencedDivTitleElement(block, existing);
            continue;
        }

        const content = block.querySelector('.pem-fenced-div-content')?.textContent?.trim() ?? '';
        const reference = createFencedDivReference(
            label,
            block.getAttribute('title') || '',
            getRenderedFencedDivClasses(block),
            0,
            content,
            typeCounters
        );

        labels.set(label, reference);
        ensureFencedDivTitleElement(block, reference);
    }
}

/** Show the current title of a div, whose number can change with other divs. */
export function updateFencedDivTitle(block: HTMLElement, { blockTitleText }: FencedDivReference): void {
    const title = block.querySelector<HTMLElement>(`:scope > .${CSS_CLASSES.FENCED_DIV_TITLE}`);
    if (title && title.textContent !== blockTitleText) {
        title.textContent = blockTitleText;
    }
}

/** Show the current titles of the divs which an element refers to, or the source of references. */
export function updateFencedDivReferences(
    element: HTMLElement,
    labels: ReadonlyMap<string, FencedDivReference>
): void {
    element.querySelectorAll<HTMLElement>(CITATION_SELECTOR).forEach(span => {
        // An embedded note has its own labels.
        if (isInEmbed(span, element)) {
            return;
        }
        const label = span.dataset.pandocDivRef ?? '';
        const keys = span.dataset.pandocDivKeys?.split(' ') ?? [label];
        if (!keys.every(key => labels.has(key))) {
            span.replaceWith(span.dataset.source ?? `@${label}`);
        } else if (label) {
            showFencedDivReference(span, labels.get(label));
        }
    });
}

export function processHydratedFencedDivReferences(
    element: HTMLElement,
    docPath: string,
    config: ProcessorConfig
): void {
    const counters = pluginStateManager.getDocumentCounters(docPath);
    if (counters.fencedDivLabels.size === 0) {
        return;
    }

    processInlineTextNodes(
        element,
        {
            element,
            postProcessorContext: {} as ReadingModeContext['postProcessorContext'],
            section: element.closest<HTMLElement>('.markdown-preview-section'),
            sectionInfo: null,
            sourcePath: docPath,
            config,
            examples: new RenderedNumbering(docPath),
            labels: DocumentLabels.ofItems([]),
            counters,
            validationLines: []
        },
        [new FencedDivReferenceInlineProcessor()]
    );
}

function ensureFencedDivTitleElement(
    block: HTMLElement,
    reference: FencedDivReference
): void {
    if (!reference.blockTitleText) {
        return;
    }

    let titleElement = block.querySelector<HTMLElement>(':scope > .pem-fenced-div-title');
    if (!titleElement) {
        titleElement = document.createElement('div');
        titleElement.className = CSS_CLASSES.FENCED_DIV_TITLE;
        const content = block.querySelector(':scope > .pem-fenced-div-content');
        block.insertBefore(titleElement, content || block.firstChild);
    }

    titleElement.textContent = reference.blockTitleText;
    titleElement.dataset.pandocDivId = reference.label;
    setTooltip(titleElement, `#${reference.label}`, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
}

function getRenderedFencedDivClasses(block: HTMLElement): string[] {
    const storedClasses = block.dataset.pandocDivClasses?.split(/\s+/).filter(Boolean);
    if (storedClasses?.length) {
        return storedClasses;
    }

    return Array.from(block.classList)
        .filter(className =>
            className.startsWith('pem-fenced-div-') &&
            className !== 'pem-fenced-div-inner' &&
            !className.startsWith('pem-fenced-div-depth-')
        )
        .map(className => className.replace('pem-fenced-div-', ''));
}
