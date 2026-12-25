import type { ReadingModeContext } from '../../pipeline/context';

import { CSS_CLASSES } from '../../../core/constants';
import { matchCustomLabelItem } from '../../../shared/lists/customLabels';
import { DocumentLabels } from '../../../shared/document/documentLabels';

import { findTextCandidates } from '../../utils/domUtils';
import { isInEmbed } from '../../utils/sectionContent';
import { createLabelMarker } from './labelElements';

/** The marker of an item in a text node, where a line of its container starts. */
interface ShownMarker {
    node: Text;
    start: number;
    /** After the spaces which follow the marker. */
    end: number;
    rawLabel: string;
}

/** Elements whose lines can be items, like those of the text in a list item without paragraphs. */
const TEXT_CONTAINERS = 'p, li, dd, td, th, caption';
/** What Obsidian puts before the text of a list item. */
const LIST_INDICATORS = '.list-bullet, .list-collapse-indicator';
/** Elements whose text Pandoc does not read as a paragraph. */
const SKIPPED = 'dt, h1, h2, h3, h4, h5, h6, pre, code';

/** Show the items of custom label lists in an element. The rest of their content stays as it is. */
export function showLabelItems({ config, element, labels }: ReadingModeContext): void {
    if (!config.enableCustomLabelLists) {
        return;
    }
    getTextContainers(element).forEach(container => {
        const markers = findMarkers(container).filter(({ rawLabel }) => labels.isDefined(rawLabel));
        if (markers.length === 0) {
            return;
        }
        if (container.tagName === 'P' && container.parentNode) {
            splitParagraph(container, markers, labels);
            return;
        }
        // Later markers in the same text come first, so that the others stay where they are.
        markers.reverse().forEach(marker => showMarker(marker, labels));
        if (container.tagName === 'P' || container.tagName === 'LI') {
            container.classList.add(CSS_CLASSES.CUSTOM_LABEL_ITEM);
        }
    });
}

/** Read the labels of the items in an element whose source is not known. */
export function readShownLabels(root: HTMLElement): DocumentLabels {
    return DocumentLabels.ofItems(getTextContainers(root)
        .flatMap(findMarkers)
        .map(({ rawLabel }) => rawLabel));
}

function getTextContainers(root: HTMLElement): HTMLElement[] {
    if (!root.textContent?.includes('{::')) {
        return [];
    }
    return [root, ...findTextCandidates(root, TEXT_CONTAINERS) as HTMLElement[]].filter(container =>
        !container.closest(SKIPPED) && !isInEmbed(container, root));
}

/** Find the markers in the text of a container, but not in the elements in it. */
function findMarkers(container: HTMLElement): ShownMarker[] {
    const markers: ShownMarker[] = [];
    let isLineStart = true;
    container.childNodes.forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
            const { data } = node as Text;
            let start = 0;
            for (const line of data.split('\n')) {
                const match = isLineStart ? matchCustomLabelItem(line) : null;
                if (match) {
                    markers.push({
                        node: node as Text,
                        start,
                        end: start + match[0].length,
                        rawLabel: match[3]
                    });
                }
                start += line.length + 1;
                isLineStart = start <= data.length || (isLineStart && line.trim() === '');
            }
        } else if (node.nodeType === Node.ELEMENT_NODE && !(node as Element).matches(LIST_INDICATORS)) {
            isLineStart = node.nodeName === 'BR';
        }
    });
    return markers;
}

/** Give each item a paragraph, which goes on until the next one. */
function splitParagraph(
    paragraph: HTMLElement,
    markers: readonly ShownMarker[],
    labels: DocumentLabels
): void {
    [...markers].reverse().forEach(marker => {
        const item = paragraph.cloneNode(false) as HTMLElement;
        item.removeAttribute('id');
        item.classList.add(CSS_CLASSES.CUSTOM_LABEL_ITEM);
        const content = showMarker(marker, labels);
        while (content.nextSibling) {
            item.prepend(paragraph.lastChild as ChildNode);
        }
        item.prepend(content);
        removeTrailingBreak(item);
        paragraph.after(item);
    });
    removeTrailingBreak(paragraph);
    if (!paragraph.hasChildNodes()) {
        paragraph.remove();
    }
}

/** Replace the source of a marker, and return the element which shows it. */
function showMarker({ node, start, end, rawLabel }: ShownMarker, labels: DocumentLabels): HTMLElement {
    const element = document.createElement('strong');
    element.append(createLabelMarker(rawLabel, labels));
    const rest = node.splitText(start);
    rest.data = `\t${rest.data.slice(end - start)}`;
    rest.before(element);
    return element;
}

/** Remove the line break before the next item. */
function removeTrailingBreak(paragraph: HTMLElement): void {
    let last = paragraph.lastChild;
    while (last && (last.nodeName === 'BR' ||
        (last.nodeType === Node.TEXT_NODE && (last as Text).data.trim() === ''))) {
        last.remove();
        last = paragraph.lastChild;
    }
}
