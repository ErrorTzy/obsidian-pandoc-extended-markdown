import { CSS_CLASSES } from '../../../core/constants';

import { getDefinitionListSequence, normalizeCandidateText } from './definitionSignature';
import { getMarkedText, getTextWithLineBreaks } from './definitionTextMatcher';

/** Elements by one of their texts, with their position among all elements of the index. */
type ElementIndex = Map<string, Map<HTMLElement, number>>;

/**
 * Finds the elements which can show a block by their text. All elements are only read once
 * while the blocks of a note are matched, and not again for each block. An element which gets
 * other content in this time already belongs to a block.
 */
export class ElementTexts {
    /** Get the text of a list in one line. */
    readonly getText = remember(list => normalizeCandidateText(list.textContent ?? ''));

    /** Get the terms and definitions of a list, each in a line. */
    readonly getSequence = remember(list => getDefinitionListSequence(list).join('\n'));

    private paragraphs: { byFirstLine: ElementIndex; byMarkedText: ElementIndex } | null = null;
    private listItems: ElementIndex | null = null;
    private lists: HTMLElement[] | null = null;

    constructor(private readonly root: HTMLElement) {}

    /** Get the definition lists which were there when the first block asked for them. */
    getLists(): HTMLElement[] {
        const selector = `dl.${CSS_CLASSES.DEFINITION_LIST}`;
        this.lists ??= [
            ...this.root.matches(selector) ? [this.root] : [],
            ...Array.from(this.root.querySelectorAll<HTMLElement>(selector))
        ];
        return this.lists.filter(list => this.root.contains(list));
    }

    /** Find paragraphs and list items by their first line, which can be a term. */
    findByFirstLine(lines: Iterable<string>): HTMLElement[] {
        this.paragraphs ??= this.readParagraphs();
        return this.find(this.paragraphs.byFirstLine, lines);
    }

    /** Find paragraphs and list items by the text after their definition marker. */
    findByMarkedText(texts: Iterable<string>): HTMLElement[] {
        this.paragraphs ??= this.readParagraphs();
        return this.find(this.paragraphs.byMarkedText, texts);
    }

    /** Find the items of native lists which start with one of some terms, or have a list which does. */
    findListItems(terms: Iterable<string>): HTMLElement[] {
        this.listItems ??= this.readListItems();
        return this.find(this.listItems, terms);
    }

    private find(index: ElementIndex, texts: Iterable<string>): HTMLElement[] {
        const found = new Map(Array.from(texts).flatMap(text => Array.from(index.get(text) ?? [])));
        return Array.from(found)
            .sort(([, position], [, otherPosition]) => position - otherPosition)
            .map(([element]) => element)
            .filter(element => this.root.contains(element));
    }

    private readParagraphs(): { byFirstLine: ElementIndex; byMarkedText: ElementIndex } {
        const byFirstLine: ElementIndex = new Map();
        const byMarkedText: ElementIndex = new Map();
        this.root.querySelectorAll<HTMLElement>('.el-p, p, li').forEach((element, position) => {
            const text = getTextWithLineBreaks(element);
            addElement(byFirstLine, getFirstLine(text), element, position);
            addElement(byMarkedText, getMarkedText(text), element, position);
        });
        return { byFirstLine, byMarkedText };
    }

    private readListItems(): ElementIndex {
        const items = Array.from(this.root.querySelectorAll<HTMLElement>('li'));
        if (this.root.matches('li')) {
            items.unshift(this.root);
        }
        const byTerm: ElementIndex = new Map();
        items.filter(item => item.parentElement?.matches('ul, ol')).forEach((item, position) => {
            addElement(byTerm, getFirstLine(getTextWithLineBreaks(item)), item, position);
            Array.from(item.children).filter(child => child.tagName === 'DL').forEach(list =>
                addElement(byTerm, this.getSequence(list as HTMLElement).split('\n')[0], item, position));
        });
        return byTerm;
    }
}

function getFirstLine(text: string): string | null {
    return text.split('\n').map(normalizeCandidateText).find(line => line !== '') ?? null;
}

function addElement(
    index: ElementIndex,
    text: string | null,
    element: HTMLElement,
    position: number
): void {
    if (text === null) {
        return;
    }
    const elements = index.get(text);
    if (elements) {
        elements.set(element, position);
    } else {
        index.set(text, new Map([[element, position]]));
    }
}

function remember<Result>(read: (element: HTMLElement) => Result): (element: HTMLElement) => Result {
    const results = new WeakMap<HTMLElement, { result: Result }>();
    return element => {
        let known = results.get(element);
        if (!known) {
            known = { result: read(element) };
            results.set(element, known);
        }
        return known.result;
    };
}
