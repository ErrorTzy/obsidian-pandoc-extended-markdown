import { setTooltip } from 'obsidian';

import { CSS_CLASSES, DECORATION_STYLES } from '../../core/constants';
import { isFencedDivControlClass } from '../utils/fencedDivReferenceMetadata';

/** The styles only tell this many nested divs apart. */
export const MAX_DEPTH_CLASS = 6;

export function createFencedDivElement(
    label: string | undefined,
    classes: string[],
    depth: number,
    title: string = '',
    blockTitleText: string = ''
): { block: HTMLElement, content: HTMLElement } {
    const block = document.createElement('div');
    const sourceClasses = getFencedDivSourceClasses(classes);
    const semanticClasses = getFencedDivCssClasses(classes)
        .map(className => `pem-fenced-div-${className}`);
    const depthClass = Math.min(depth, MAX_DEPTH_CLASS);
    block.className = [
        'pem-fenced-div',
        ...sourceClasses,
        depth > 1 ? 'pem-fenced-div-inner' : undefined,
        depth > 1 ? `pem-fenced-div-depth-${depthClass}` : undefined,
        ...semanticClasses
    ].filter(Boolean).join(' ');

    if (label) {
        block.dataset.pandocDivId = label;
    }
    if (classes.length > 0) {
        block.dataset.pandocDivClasses = classes.join(' ');
    }
    if (title) {
        block.setAttribute('title', title);
    }

    if (blockTitleText) {
        const titleElement = document.createElement('div');
        titleElement.className = CSS_CLASSES.FENCED_DIV_TITLE;
        titleElement.textContent = blockTitleText;
        if (label) {
            titleElement.dataset.pandocDivId = label;
            setTooltip(titleElement, `#${label}`, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
        }
        block.appendChild(titleElement);
    }

    const content = document.createElement('div');
    content.className = 'pem-fenced-div-content';

    block.appendChild(content);

    return { block, content };
}

function getFencedDivSourceClasses(classes: string[]): string[] {
    const sourceClasses: string[] = [];
    const seen = new Set<string>();

    for (const className of classes) {
        if (!className || /\s/.test(className) || seen.has(className)) {
            continue;
        }

        seen.add(className);
        sourceClasses.push(className);
    }

    return sourceClasses;
}

/** Get the names which styles can use for the classes of a div, after a prefix. */
export function getFencedDivCssClasses(classes: string[]): string[] {
    const cssClasses: string[] = [];
    const seen = new Set<string>();

    for (const className of classes) {
        if (isFencedDivControlClass(className)) {
            continue;
        }

        const cssClass = normalizeFencedDivCssClass(className);
        if (!cssClass || seen.has(cssClass)) {
            continue;
        }

        seen.add(cssClass);
        cssClasses.push(cssClass);
    }

    return cssClasses;
}

function normalizeFencedDivCssClass(className: string): string | undefined {
    return className
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || undefined;
}
