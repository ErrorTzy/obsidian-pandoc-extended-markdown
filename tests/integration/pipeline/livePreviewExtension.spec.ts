import type { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';

import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { App, Component, editorInfoField, editorLivePreviewField } from 'obsidian';
import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { pandocExtendedMarkdownExtension } from '../../../src/live-preview/extension';
import * as decorations from '../../../src/live-preview/decorations/createDecorations';
import * as documentTables from '../../../src/shared/document/documentTables';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';

const REBUILD_INTERVAL_MS = 100;

describe('the Live Preview extension', () => {
    const views: EditorView[] = [];
    let settings: PandocExtendedMarkdownSettings;

    /** Open a note, with the cursor at its start. */
    const open = (doc: string, { path = 'note.md', isLivePreview = true, parent = document.body } = {}): EditorView => {
        const view = new EditorView({
            state: EditorState.create({
                doc,
                extensions: [
                    editorInfoField.init(() => ({ file: { path } }) as never),
                    editorLivePreviewField.init(() => isLivePreview),
                    pandocExtendedMarkdownExtension(() => settings, { app: new App(), component: new Component() })
                ]
            }),
            parent
        });
        views.push(view);
        return view;
    };
    const getText = (view: EditorView): string | null => view.contentDOM.textContent;
    const getExampleCount = (path: string): number | undefined =>
        pluginStateManager.getDocumentState(path).examples?.all.length;

    beforeEach(() => {
        jest.useFakeTimers();
        settings = normalizeSettings({});
    });

    afterEach(() => {
        views.splice(0).forEach(view => view.destroy());
        pluginStateManager.clearAllStates();
        document.body.replaceChildren();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('renders terms and markers', () => {
        const view = open('Text\n\nTerm\n\n:   one');
        expect(getText(view)).toBe('TextTerm• one');
        expect(view.contentDOM.querySelector('.cm-pem-definition-term')?.textContent).toBe('Term');
    });

    it('renders nothing in source mode', () => {
        expect(getText(open('Text\n\n#. one', { isLivePreview: false }))).toBe('Text#. one');
    });

    it('renders again after the cursor moves, and soon after an edit', () => {
        const view = open('Text\n\n#. one');
        expect(getText(view)).toBe('Text1. one');
        view.dispatch({ selection: { anchor: 6 } });
        expect(getText(view)).toBe('Text#. one');

        view.dispatch({ changes: { from: view.state.doc.length, insert: '\n#. two' }, selection: { anchor: 0 } });
        expect(getText(view)).toBe('Text#. one#. two');
        jest.advanceTimersByTime(REBUILD_INTERVAL_MS);
        expect(getText(view)).toBe('Text1. one2. two');
    });

    it('stays usable if a note cannot be rendered', () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const create = jest.spyOn(decorations, 'createDecorations').mockImplementationOnce(() => {
            throw new RangeError('Maximum call stack size exceeded');
        });
        const view = open('Text\n\n#. one');
        expect(getText(view)).toBe('Text#. one');
        create.mockRestore();
        view.dispatch({ selection: { anchor: 1 } });
        expect(getText(view)).toBe('Text1. one');
    });

    it('keeps edits if the tables of a note cannot be read', () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const view = open('a | b\n--- | ---\nc | d');
        const read = jest.spyOn(documentTables, 'parseTableDocument').mockImplementationOnce(() => {
            throw new RangeError('Maximum call stack size exceeded');
        });
        view.dispatch({ changes: { from: view.state.doc.length, insert: '\n\ntext' } });
        expect(read).toHaveBeenCalled();
        expect(view.state.doc.toString()).toBe('a | b\n--- | ---\nc | d\n\ntext');
    });

    it('tells Reading mode the numbers of its own note, whichever one is active', () => {
        open('(@a) one', { path: 'first.md' });
        open('(@b) one\n(@c) two', { path: 'second.md' });
        expect(getExampleCount('first.md')).toBe(1);
        expect(getExampleCount('second.md')).toBe(2);

        views[0].dispatch({ selection: { anchor: 1 } });
        expect(getExampleCount('second.md')).toBe(2);
    });

    it('does not take the text of a table cell for that of its note', () => {
        open('(@a) one\n(@b) two');
        const cell = document.body.appendChild(document.createElement('div'));
        cell.className = 'table-cell-wrapper';
        const view = open('(@a) cell', { parent: cell });
        view.dispatch({ selection: { anchor: 1 } });
        expect(getExampleCount('note.md')).toBe(2);
    });
});
