import { EditorView } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { editorLivePreviewField } from 'obsidian';
import { pandocExtendedMarkdownExtension } from '../../../src/live-preview/extension';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { listDecorations } from '../../helpers/codemirror';

describe('Definition List Bug Reproduction', () => {
    let view: EditorView;
    let container: HTMLElement;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        view?.destroy();
        document.body.removeChild(container);
    });

    it.each([
        ['in legacy mode', false],
        ['with new pipeline', true]
    ])('should process definition list terms and bullets %s', (_name, useNewPipeline) => {
        const settings = { ...DEFAULT_SETTINGS, useNewPipeline };
        const getSettings = () => settings;
        const getDocPath = () => 'test.md';

        const doc = `Term 1

:   Definition 1 - This is the first definition`;

        view = new EditorView({
            state: EditorState.create({
                doc,
                extensions: [
                    pandocExtendedMarkdownExtension(getSettings, getDocPath),
                    editorLivePreviewField.init(() => true) // Enable live preview
                ]
            }),
            parent: container
        });

        // Force a decoration update
        view.dispatch({ effects: [] });

        const decorations = view.state.facet(EditorView.decorations)
            .flatMap(source => listDecorations(typeof source === 'function' ? source(view) : source));

        // Term is at position 0-6 ("Term 1")
        expect(decorations.some(({ from, to, spec }) =>
            from === 0 && to === 6 && spec.class?.includes('pem-definition-term'))).toBe(true);
        // Bullet area is at position 8-12 (":   ")
        expect(decorations.some(({ from, to, spec }) =>
            from === 8 && to === 12 && spec.widget)).toBe(true);
    });
});
