import type { ReadingModeContext } from '../../pipeline/context';
import type { ExampleItem } from './exampleNumbering';

import { CSS_CLASSES } from '../../../core/constants';

/** The items which elements show, with lines relative to those of their sections. */
const shownExamples = new WeakMap<Element, ExampleItem>();

/** Give an element the number of the example which it shows. */
export function numberExample(
    element: HTMLElement,
    item: ExampleItem,
    { examples, sectionInfo }: ReadingModeContext
): void {
    showExampleNumber(element, examples.takeNumber(item));
    rememberExample(element, item, sectionInfo);
}

export function rememberExample(
    element: HTMLElement,
    item: ExampleItem,
    sectionInfo: { lineStart: number } | null
): void {
    shownExamples.set(element, {
        ...item,
        line: item.line === undefined || !sectionInfo ? undefined : item.line - sectionInfo.lineStart
    });
}

export function getShownExample(element: Element): ExampleItem | null {
    return shownExamples.get(element) ?? null;
}

export function showExampleNumber(element: HTMLElement, number: number): void {
    element.classList.add(CSS_CLASSES.EXAMPLE_ITEM);
    element.dataset.exampleNumber = String(number);
}
