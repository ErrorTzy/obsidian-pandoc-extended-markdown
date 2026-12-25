/** Classes which Obsidian gives to the lines and texts of its own lists. */
import { CSS_CLASSES } from '../../core/constants';

const TEXT_CLASSES = [CSS_CLASSES.CM_LIST_1, CSS_CLASSES.CM_LIST_2, CSS_CLASSES.CM_LIST_3];

export function getListLineClasses(level: number): string {
    return `${CSS_CLASSES.LIST_LINE} ${CSS_CLASSES.LIST_LINE}-${level}`;
}

/** There are only three of these, which repeat for deeper lists. */
export function getListTextClass(level: number): string {
    return TEXT_CLASSES[(level - 1) % TEXT_CLASSES.length];
}
