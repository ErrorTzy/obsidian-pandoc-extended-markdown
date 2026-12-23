import { EditorView } from '@codemirror/view';
import { CSS_CLASSES } from '../../core/constants';
import { appendUnderlinedText } from '../../shared/underline/underlineMarkup';
import { BaseWidget } from './BaseWidget';

// Widget for superscript
export class SuperscriptWidget extends BaseWidget {
    constructor(
        private content: string,
        view?: EditorView,
        pos?: number
    ) {
        super(view, pos);
    }

    protected createRootElement(): HTMLElement {
        return document.createElement('sup');
    }

    protected applyStyles(element: HTMLElement): void {
        element.className = CSS_CLASSES.SUPERSCRIPT;
    }

    protected setContent(element: HTMLElement): void {
        appendUnderlinedText(element, this.content);
    }

    eq(other: SuperscriptWidget): boolean {
        return other.content === this.content && other.pos === this.pos;
    }
}

// Widget for subscript
export class SubscriptWidget extends BaseWidget {
    constructor(
        private content: string,
        view?: EditorView,
        pos?: number
    ) {
        super(view, pos);
    }

    protected createRootElement(): HTMLElement {
        return document.createElement('sub');
    }

    protected applyStyles(element: HTMLElement): void {
        element.className = CSS_CLASSES.SUBSCRIPT;
    }

    protected setContent(element: HTMLElement): void {
        appendUnderlinedText(element, this.content);
    }

    eq(other: SubscriptWidget): boolean {
        return other.content === this.content && other.pos === this.pos;
    }
}

export class SmartDashWidget extends BaseWidget {
    constructor(
        private content: string,
        view?: EditorView,
        pos?: number
    ) {
        super(view, pos);
    }

    protected applyStyles(element: HTMLElement): void {
        element.className = CSS_CLASSES.SMART_DASH;
    }

    protected setContent(element: HTMLElement): void {
        element.textContent = this.content;
    }

    eq(other: SmartDashWidget): boolean {
        return other.content === this.content && other.pos === this.pos;
    }
}
