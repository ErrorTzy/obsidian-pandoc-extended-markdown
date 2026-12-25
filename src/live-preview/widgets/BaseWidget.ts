import { EditorView, WidgetType } from '@codemirror/view';

/**
 * What the editor shows instead of some source.
 *
 * An editor keeps the element of a widget as long as a new one is equal to it, so widgets must not
 * know their position: an edit moves all of them behind it, and creating them again for each
 * keystroke takes long. Handlers get the position from the element.
 *
 * The widgets of tables only extend `WidgetType`, as they show text in which a click has a place of
 * its own. Here, it puts the cursor at the start of the source.
 */
export abstract class BaseWidget extends WidgetType {
    /** Whether a click puts the cursor at the source, so that it is shown. */
    protected readonly movesCursor: boolean = true;

    protected abstract render(view: EditorView): HTMLElement;

    abstract eq(other: WidgetType): boolean;

    toDOM(view: EditorView): HTMLElement {
        const element = this.render(view);
        if (this.movesCursor) {
            element.addEventListener('mousedown', event => {
                event.preventDefault();
                event.stopPropagation();
                view.dispatch({ selection: { anchor: view.posAtDOM(element) } });
                view.focus();
            });
        }
        return element;
    }

    ignoreEvent(): boolean {
        return false;
    }
}
