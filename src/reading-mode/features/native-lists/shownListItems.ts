import type { PreviewSections } from '../../utils/previewSections';
import type { NativeListKind } from './sourceLine';

import { isInEmbed } from '../../utils/sectionContent';

const LINE_ATTRIBUTE = 'data-line';
const FOOTNOTE = 'section.footnotes > ol > li';
/** The section with all footnotes, which has the position of the last line. */
const FOOTNOTE_SECTION = '.el-section';

type ItemsByLine = ReadonlyMap<number, readonly HTMLLIElement[]>;

/** Finds the list items of a preview by the lines where they start in the source. */
export class ShownListItems {
    /** Obsidian only makes one, for all footnotes. */
    readonly footnoteSections: readonly HTMLElement[];
    private readonly itemsBySection = new Map<HTMLElement, ItemsByLine>();

    constructor(private readonly preview: PreviewSections) {
        this.footnoteSections = preview.sections.filter(section => section.matches(FOOTNOTE_SECTION));
    }

    /** Get the list item which starts in a line, or the outermost one of several. */
    getItem(line: number, kind: NativeListKind): HTMLLIElement | null {
        const item = this.getItems(line).find(candidate => !candidate.matches(FOOTNOTE));
        return item?.parentElement?.tagName.toLowerCase() === kind ? item : null;
    }

    /** Get the item for the footnote which is defined in a line. */
    getFootnote(line: number): HTMLLIElement | null {
        return this.getItems(line).find(item => item.matches(FOOTNOTE)) ?? null;
    }

    private getItems(line: number): HTMLLIElement[] {
        const sections = this.preview.find(line, line).sections;
        const hosts = new Set([
            ...sections,
            ...sections.map(section => this.preview.getHost(section)),
            ...this.footnoteSections
        ]);
        return Array.from(hosts).flatMap(section => this.getItemsOfSection(section).get(line) ?? [])
            // Obsidian can have rendered the section again since its items were read.
            .filter(item => this.preview.getShownSection(item) !== null);
    }

    private getItemsOfSection(section: HTMLElement): ItemsByLine {
        let items = this.itemsBySection.get(section);
        if (!items) {
            items = this.readItems(section);
            this.itemsBySection.set(section, items);
        }
        return items;
    }

    private readItems(section: HTMLElement): ItemsByLine {
        const items = new Map<number, HTMLLIElement[]>();
        for (const item of Array.from(section.querySelectorAll<HTMLLIElement>(`li[${LINE_ATTRIBUTE}]`))) {
            const line = getItemLine(item, this.preview);
            if (line !== null) {
                items.set(line, [...items.get(line) ?? [], item]);
            }
        }
        return items;
    }
}

/** Get the line where a list item starts, or null if it is one of an embedded note. */
export function getItemLine(item: HTMLElement, preview: PreviewSections): number | null {
    const section = preview.getShownSection(item);
    const position = section && preview.getPosition(section);
    return !section || !position || isInEmbed(item, section)
        ? null
        : position.lineStart + Number(item.getAttribute(LINE_ATTRIBUTE));
}
