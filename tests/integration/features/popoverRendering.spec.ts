import { App, Component, MarkdownRenderer } from 'obsidian';

import { createDecorations } from '../../../src/live-preview/decorations/createDecorations';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { createRenderedView, listWidgets } from '../../helpers/codemirror';

const NOTE = [
    '(@a) one', '(@b) *see* (@a)', '', '{::P(#a)} from', '{::P(#b)} *to* {::P(#a)}', '',
    '::: {.theorem #thm title="Theorem &"}', 'after (@a)', ':::', ''
].join('\n');

describe('previews of references in Live Preview', () => {
    beforeEach(() => jest.spyOn(MarkdownRenderer, 'render').mockReset().mockResolvedValue(undefined));

    const showReference = (note: string, reference: string): HTMLElement => {
        const view = createRenderedView(`${note}\nsee ${reference}`);
        const decorations = createDecorations(
            view, normalizeSettings({}), { app: new App(), component: new Component() });
        return listWidgets(decorations).slice(-1)[0].toDOM(view);
    };
    const getPreview = (element: HTMLElement): string | undefined => {
        element.dispatchEvent(new MouseEvent('mouseenter'));
        return jest.mocked(MarkdownRenderer.render).mock.lastCall?.[1];
    };

    it.each([
        ['(@b)', '(2)', '*see* (1)'],
        ['{::P(#b)}', '(P2)', '*to* (P1)'],
        ['@thm', 'Theorem 1', 'after (1)']
    ])('renders the Markdown of %s, with the references in it', (reference, text, preview) => {
        const element = showReference(NOTE, reference);
        expect(element.textContent).toBe(text);
        expect(getPreview(element)).toBe(preview);
    });

    it('tells apart what is referred to', () => {
        expect(showReference(NOTE, '@thm').dataset).toMatchObject({ pandocDivRef: 'thm' });
        expect(showReference(NOTE, '{::P(#b)}').dataset).toMatchObject({ customLabelRef: 'P2' });
    });

    it('shows no preview of an empty item', () => {
        expect(getPreview(showReference('(@a)\n\nText\n', '(@a)'))).toBeUndefined();
    });
});
