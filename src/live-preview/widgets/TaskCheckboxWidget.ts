import type { EditorView } from '@codemirror/view';

import { BaseWidget } from './BaseWidget';
import { createElement } from './elements';

/** The checkbox of an item in a list which Obsidian does not know. */
export class TaskCheckboxWidget extends BaseWidget {
    protected readonly movesCursor = false;

    constructor(private readonly character: ' ' | 'x' | 'X') {
        super();
    }

    protected render(view: EditorView): HTMLElement {
        const element = createElement('label', 'task-list-label');
        const checkbox = createElement('input', 'task-list-item-checkbox');
        checkbox.type = 'checkbox';
        checkbox.checked = this.character !== ' ';
        checkbox.dataset.task = this.character;
        checkbox.addEventListener('input', () => toggleTask(view, view.posAtDOM(element)));
        element.addEventListener('mousedown', event => event.preventDefault());
        element.append(checkbox);
        return element;
    }

    eq(other: TaskCheckboxWidget): boolean {
        return other.character === this.character;
    }
}

function toggleTask(view: EditorView, checkboxStart: number): void {
    const from = checkboxStart + 1;
    const to = from + 1;
    const character = view.state.doc.sliceString(from, to);
    if (/^[ xX]$/.test(character)) {
        view.dispatch({ changes: { from, to, insert: character === ' ' ? 'x' : ' ' } });
    }
}
