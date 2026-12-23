import { EditorView } from '@codemirror/view';
import type { TextStyle } from '../../shared/textStyles/textStyles';
import { CSS_CLASSES } from '../../core/constants';
import { appendStyledText } from '../../shared/textStyles/textStyleMarkup';
import { BaseWidget } from './BaseWidget';

// Widget for superscript
export class SuperscriptWidget extends BaseWidget {
    constructor(
        private content: string,
        view?: EditorView,
        pos?: number,
        private readonly textStyles: readonly TextStyle[] = []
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
        appendStyledText(element, this.content, this.textStyles);
    }

    eq(other: SuperscriptWidget): boolean {
        return other.content === this.content && other.pos === this.pos &&
            other.textStyles.join() === this.textStyles.join();
    }
}

// Widget for subscript
export class SubscriptWidget extends BaseWidget {
    constructor(
        private content: string,
        view?: EditorView,
        pos?: number,
        private readonly textStyles: readonly TextStyle[] = []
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
        appendStyledText(element, this.content, this.textStyles);
    }

    eq(other: SubscriptWidget): boolean {
        return other.content === this.content && other.pos === this.pos &&
            other.textStyles.join() === this.textStyles.join();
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
