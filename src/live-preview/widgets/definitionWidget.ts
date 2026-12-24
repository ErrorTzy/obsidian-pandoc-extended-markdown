import { EditorView, WidgetType } from '@codemirror/view';
import { BaseWidget } from './BaseWidget';

// Widget for definition list bullets
export class DefinitionBulletWidget extends BaseWidget {
    constructor(view?: EditorView, pos?: number) {
        super(view, pos);
    }

    protected applyStyles(element: HTMLElement): void {
        element.className = 'cm-formatting cm-formatting-list cm-formatting-list-ul cm-list-1 pem-list-marker';
    }

    protected setContent(element: HTMLElement): void {
        element.textContent = '• ';
    }

    eq(other: WidgetType): boolean {
        return other instanceof DefinitionBulletWidget;
    }
}
