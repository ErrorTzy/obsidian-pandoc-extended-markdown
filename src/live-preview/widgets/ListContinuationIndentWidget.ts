import { WidgetType } from '@codemirror/view';
import { CSS_CLASSES } from '../../core/constants';
import { createElement } from './elements';

const MAX_LEVEL_CLASS = 4;

/** Indents a line up to the text of its list item, with the elements which Obsidian uses for that. */
export class ListContinuationIndentWidget extends WidgetType {
    constructor(private readonly width: number, private readonly level: number) {
        super();
    }

    eq(other: ListContinuationIndentWidget): boolean {
        return this.width === other.width && this.level === other.level;
    }

    toDOM(): HTMLElement {
        const outer = createElement('span', 'cm-indent-spacing');
        const inner = createElement('span', 'cm-indent-spacing');
        const levelClass = `cm-hmd-list-indent-${Math.min(this.level, MAX_LEVEL_CLASS)}`;
        const indent = createElement(
            'span', `cm-hmd-list-indent ${levelClass} ${CSS_CLASSES.LIST_CONTINUATION_WIDGET}`, '\u00A0');
        indent.setCssProps({ width: `${this.width}px` });
        indent.setAttribute('aria-hidden', 'true');
        inner.append(indent);
        outer.append(inner);
        return outer;
    }

    ignoreEvent(): boolean {
        return false;
    }
}
