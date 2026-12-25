import { CSS_CLASSES } from '../../core/constants';
import { BaseWidget } from './BaseWidget';
import { addTooltip, createElement } from './elements';

export class FencedDivHeaderWidget extends BaseWidget {
    constructor(private readonly id: string | undefined, private readonly title: string) {
        super();
    }

    protected render(): HTMLElement {
        const element = createElement('span', CSS_CLASSES.FENCED_DIV_HEADER, this.title);
        element.classList.toggle(CSS_CLASSES.FENCED_DIV_TITLE, this.title !== '');
        if (this.id) {
            element.dataset.pandocDivId = this.id;
            addTooltip(element, `#${this.id}`);
        }
        return element;
    }

    eq(other: FencedDivHeaderWidget): boolean {
        return other.id === this.id && other.title === this.title;
    }
}

export class FencedDivClosingWidget extends BaseWidget {
    protected render(): HTMLElement {
        const element = createElement('span', CSS_CLASSES.FENCED_DIV_CLOSING);
        addTooltip(element, 'End fenced div');
        return element;
    }

    eq(): boolean {
        return true;
    }
}
