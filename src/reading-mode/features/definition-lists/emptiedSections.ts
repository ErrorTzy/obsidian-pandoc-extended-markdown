import { CSS_CLASSES } from '../../../core/constants';

import type { PreviewSections } from '../../utils/previewSections';

import { getSectionContent, replaceSectionContent } from '../../utils/sectionContent';

interface EmptiedSection {
    content: Node[];
    /** The list which shows the content now. */
    list: HTMLElement;
}

const emptiedSections = new WeakMap<HTMLElement, EmptiedSection>();

/**
 * Empty a section whose content is shown by a list in another one. Obsidian would add a removed
 * section again whenever it gets near the visible part, and leave room for it until then.
 */
export function emptySection(
    section: HTMLElement,
    list: HTMLElement,
    preview: PreviewSections
): void {
    const content = getSectionContent(section);
    if (content.length > 0) {
        emptiedSections.set(section, { content, list });
        replaceSectionContent(section, []);
        preview.markChanged(section);
    }
}

/** Get the list which shows the content of an emptied section. */
export function getListOfSection(section: HTMLElement): HTMLElement | null {
    return getSectionContent(section).length > 0 ? null : emptiedSections.get(section)?.list ?? null;
}

/**
 * Mark a list with nothing but emptied sections after it. Obsidian leaves no room after what is
 * the last element of a note, but only looks at the last section for that.
 */
export function markLastList(preview: PreviewSections): void {
    const sections = preview.shownSections;
    let index = sections.length - 1;
    while (index > 0 && getListOfSection(sections[index])) {
        index--;
    }
    const last = index < sections.length - 1 ? sections[index].lastElementChild : null;
    const mark = (list: Element): void => {
        const section = preview.getSection(list as HTMLElement);
        const isLast = list === last;
        if (section && list.classList.contains(CSS_CLASSES.DEFINITION_LIST_LAST) !== isLast) {
            list.classList.toggle(CSS_CLASSES.DEFINITION_LIST_LAST, isLast);
            preview.markChanged(section);
        }
    };
    preview.container.querySelectorAll(`.${CSS_CLASSES.DEFINITION_LIST_LAST}`).forEach(mark);
    if (last?.matches(`.${CSS_CLASSES.DEFINITION_LIST}`)) {
        mark(last);
    }
}

/** Give a section its content back, unless Obsidian has rendered it again. */
export function restoreSection(section: HTMLElement, preview: PreviewSections): void {
    const emptied = emptiedSections.get(section);
    emptiedSections.delete(section);
    if (emptied && getSectionContent(section).length === 0) {
        replaceSectionContent(section, emptied.content);
        preview.markChanged(section);
    }
}
