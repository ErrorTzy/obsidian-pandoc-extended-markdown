import type { EditorView } from '@codemirror/view';

import { finishRenderMath, loadMathJax, renderMath } from 'obsidian';
import { CSS_CLASSES } from '../../core/constants';
import { handleError } from '../../shared/utils/errorHandler';
import { BaseWidget } from './BaseWidget';
import { createElement } from './elements';

/** Math which Obsidian's own editor leaves as source. */
export class InlineMathWidget extends BaseWidget {
    constructor(private readonly source: string, private readonly isDisplay: boolean) {
        super();
    }

    protected render(view: EditorView): HTMLElement {
        const element = createElement('span', `math ${CSS_CLASSES.STYLED_MATH}`);
        void this.renderMath(element, view);
        return element;
    }

    private async renderMath(element: HTMLElement, view: EditorView): Promise<void> {
        try {
            // A document whose only math is in brackets has not loaded MathJax yet.
            await loadMathJax();
            element.replaceChildren(renderMath(this.source, this.isDisplay));
            await finishRenderMath();
        } catch (error) {
            element.textContent = this.source;
            handleError(error, 'Render math in styled text');
        }
        view.requestMeasure();
    }

    eq(other: InlineMathWidget): boolean {
        return other.source === this.source && other.isDisplay === this.isDisplay;
    }
}
