import { renderNoteNumber } from '../../../shared/rendering/tableContentRenderer';
import { getElementNodes } from '../../utils/domUtils';

const NOTE_ATTRIBUTE = 'data-pem-note';
const LITERAL_NOTE = new RegExp(`<span ${NOTE_ATTRIBUTE}="(\\d+)"></span>`, 'g');
/** Obsidian labels the references of inline notes itself, such as `[inline0`. */
const INLINE_LABEL = '[inline';

/**
 * Carries footnote references over to content which is rendered again. Obsidian
 * numbers them for the whole document, and its notes link back to their ids.
 */
export class RenderedNotes {
    private readonly available = new Map<string | null, HTMLElement[]>();
    /** The first reference to each note, for one which has more than Obsidian has rendered. */
    private readonly first = new Map<string, HTMLElement>();
    private readonly taken: Array<{ element: HTMLElement; source: string }> = [];

    constructor(
        originals: readonly Node[],
        /** Finds any reference to a note, for one which Obsidian took for code. */
        private readonly findReference: (label: string) => HTMLElement | null = () => null
    ) {
        getElementNodes(originals).flatMap(getNoteReferences).forEach(({ label, element }) => {
            this.available.set(label, [...this.available.get(label) ?? [], element]);
            if (label !== null && !this.first.has(label)) {
                this.first.set(label, element);
            }
        });
    }

    /** Markup which `restore` exchanges for the reference itself. */
    readonly render = (label: string | null, number: number | string): string => {
        this.taken.push({
            element: this.take(label) ?? createNoteNumber(label, number),
            source: label === null ? '^[…]' : `[^${label}]`
        });
        return `<span ${NOTE_ATTRIBUTE}="${this.taken.length - 1}"></span>`;
    };

    restore(root: HTMLElement): void {
        root.querySelectorAll(`[${NOTE_ATTRIBUTE}]`).forEach(placeholder => {
            const note = this.taken[Number(placeholder.getAttribute(NOTE_ATTRIBUTE))];
            if (note) {
                placeholder.replaceWith(note.element);
            }
        });
        root.querySelectorAll('code').forEach(code => {
            if (code.textContent?.includes(NOTE_ATTRIBUTE)) {
                code.textContent = code.textContent.replace(LITERAL_NOTE, (literal, index: string) =>
                    this.taken[Number(index)]?.source ?? literal);
            }
        });
    }

    private take(label: string | null): HTMLElement | null {
        const reference = this.available.get(label)?.shift();
        if (reference) {
            return reference.cloneNode(true) as HTMLElement;
        }
        const other = label === null ? null : this.findReference(label) ?? this.first.get(label);
        const copy = other?.cloneNode(true) as HTMLElement | undefined;
        // Only one reference can be the target of a link from the note.
        copy?.removeAttribute('id');
        copy?.removeAttribute('data-footnote-id');
        return copy ?? null;
    }
}

export function getNoteReferences(
    root: ParentNode
): Array<{ label: string | null; element: HTMLElement }> {
    return Array.from(root.querySelectorAll('a[data-footref]')).flatMap(link => {
        const label = link.getAttribute('data-footref') ?? '';
        const element = link.closest<HTMLElement>('sup');
        return element
            ? [{ label: label.startsWith(INLINE_LABEL) ? null : label, element }]
            : [];
    });
}

function createNoteNumber(label: string | null, number: number | string): HTMLElement {
    const template = new DOMParser().parseFromString(renderNoteNumber(label, number), 'text/html');
    return document.importNode(template.body.firstElementChild as HTMLElement, true);
}
