import type { EditorView } from '@codemirror/view';

import { EditorState } from '@codemirror/state';
import { TaskCheckboxWidget } from '../../../src/live-preview/widgets/TaskCheckboxWidget';
import { TextWidget } from '../../../src/live-preview/widgets/textWidgets';

describe('widgets in Live Preview', () => {
    /** An editor in which the element of a widget is at a position. */
    const createView = (position: number, doc = ''): EditorView => ({
        contentDOM: document.createElement('div'),
        dispatch: jest.fn(),
        focus: jest.fn(),
        posAtDOM: () => position,
        state: EditorState.create({ doc })
    }) as unknown as EditorView;

    it('let the editor handle all events', () => {
        expect(new TextWidget('–', '').ignoreEvent()).toBe(false);
    });

    it('put the cursor where they are, and not where they were created', () => {
        const view = createView(25);
        new TextWidget('–', '').toDOM(view).dispatchEvent(new MouseEvent('mousedown'));
        expect(view.dispatch).toHaveBeenCalledWith({ selection: { anchor: 25 } });
        expect(view.focus).toHaveBeenCalled();
    });

    it.each([[' ', 'x'], ['x', ' '], ['X', ' ']] as const)('toggle the task [%s]', (character, insert) => {
        const view = createView(11, `new line\n- [${character}] task`);
        const element = new TaskCheckboxWidget(character).toDOM(view);
        view.contentDOM.append(element);
        element.querySelector('input')?.dispatchEvent(new Event('input'));
        expect(view.dispatch).toHaveBeenCalledWith({ changes: { from: 12, to: 13, insert } });
    });
});
