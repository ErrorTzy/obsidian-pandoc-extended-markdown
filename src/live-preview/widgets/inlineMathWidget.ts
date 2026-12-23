import { EditorView } from '@codemirror/view';
import { finishRenderMath, loadMathJax, renderMath } from 'obsidian';

import { CSS_CLASSES } from '../../core/constants';

import { handleError } from '../../shared/utils/errorHandler';
import { BaseWidget } from './BaseWidget';

/** Math which Obsidian's own editor leaves as source. */
export class InlineMathWidget extends BaseWidget {
    constructor(
        private readonly source: string,
        private readonly display: boolean,
        view?: EditorView,
        pos?: number
    ) {
        super(view, pos);
    }

    protected applyStyles(element: HTMLElement): void {
        element.className = `math ${CSS_CLASSES.STYLED_MATH}`;
    }

    protected setContent(element: HTMLElement): void {
        void this.render(element);
    }

    private async render(element: HTMLElement): Promise<void> {
        try {
            // A document whose only math is in brackets has not loaded MathJax yet.
            await loadMathJax();
            element.replaceChildren(renderMath(this.source, this.display));
            await finishRenderMath();
        } catch (error) {
            element.textContent = this.source;
            handleError(error, 'Render math in styled text');
        }
        this.view?.requestMeasure();
    }

    eq(other: InlineMathWidget): boolean {
        return other.source === this.source && other.display === this.display &&
            other.pos === this.pos;
    }
}
