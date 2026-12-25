import { CSS_CLASSES, DECORATION_STYLES } from '../../core/constants';
import { getListTextClass } from '../decorations/listClasses';
import { BaseWidget } from './BaseWidget';
import { addTooltip, createElement } from './elements';

/** The marker of an item in an ordered list, or in one with custom labels. */
export class ListMarkerWidget extends BaseWidget {
    /** @param exampleLabel The label of an example, which is empty if it has none */
    constructor(
        private readonly text: string,
        private readonly level: number,
        private readonly exampleLabel?: string
    ) {
        super();
    }

    protected render(): HTMLElement {
        const element = createElement('span', [
            CSS_CLASSES.CM_FORMATTING,
            CSS_CLASSES.CM_FORMATTING_LIST,
            CSS_CLASSES.CM_FORMATTING_LIST_OL,
            getListTextClass(this.level),
            CSS_CLASSES.PANDOC_LIST_MARKER
        ].join(' '));
        element.append(createElement('span', CSS_CLASSES.LIST_NUMBER, `${this.text} `));
        if (this.exampleLabel !== undefined) {
            element.classList.add(CSS_CLASSES.EXAMPLE_REF);
            addTooltip(element, `@${this.exampleLabel}`);
        }
        return element;
    }

    eq(other: ListMarkerWidget): boolean {
        return other.text === this.text && other.level === this.level && other.exampleLabel === this.exampleLabel;
    }
}

/** The marker of an item in an unordered list, which the styles replace by a bullet. */
export class BulletWidget extends BaseWidget {
    constructor(private readonly marker: string) {
        super();
    }

    protected render(): HTMLElement {
        const element = createElement('span',
            `${CSS_CLASSES.CM_FORMATTING} ${CSS_CLASSES.CM_FORMATTING_LIST} ${CSS_CLASSES.CM_FORMATTING_LIST_UL}`);
        element.append(createElement('span', CSS_CLASSES.LIST_BULLET, this.marker), ' ');
        return element;
    }

    eq(other: BulletWidget): boolean {
        return other.marker === this.marker;
    }
}

export class DefinitionBulletWidget extends BaseWidget {
    protected render(): HTMLElement {
        return createElement('span', [
            CSS_CLASSES.CM_FORMATTING,
            CSS_CLASSES.CM_FORMATTING_LIST,
            CSS_CLASSES.CM_FORMATTING_LIST_UL,
            CSS_CLASSES.CM_LIST_1,
            CSS_CLASSES.PANDOC_LIST_MARKER
        ].join(' '), '• ');
    }

    eq(): boolean {
        return true;
    }
}

/** The marker of an item whose label belongs to an earlier one. */
export class DuplicateLabelWidget extends BaseWidget {
    constructor(
        private readonly marker: string,
        private readonly firstLine: number,
        private readonly firstContent: string
    ) {
        super();
    }

    protected render(): HTMLElement {
        const element = createElement('span', CSS_CLASSES.DUPLICATE_MARKERS, `${this.marker} `);
        const limit = DECORATION_STYLES.LINE_TRUNCATION_LIMIT;
        const content = this.firstContent.length > limit
            ? `${this.firstContent.slice(0, limit)}...`
            : this.firstContent;
        addTooltip(element, `Duplicate label at line ${this.firstLine}: ${content}`);
        return element;
    }

    eq(other: DuplicateLabelWidget): boolean {
        return other.marker === this.marker &&
            other.firstLine === this.firstLine &&
            other.firstContent === this.firstContent;
    }
}
