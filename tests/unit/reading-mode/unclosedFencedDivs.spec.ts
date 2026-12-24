import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { FakePreview, SectionInput } from './tables/fakePreview';

const TEXT = 'before\n\n::: note\n\ninside\n';
const SECTIONS: SectionInput[] = [['<p>before</p>', 0], ['<p>::: note</p>', 2], ['<p>inside</p>', 4]];

const waitForProcessing = (): Promise<void> =>
    new Promise(resolve => window.setTimeout(resolve, 150));

describe.each([['open', false], ['embedded', true]])('unclosed fenced divs in an %s note', (_name, isEmbedded) => {
    const previews: FakePreview[] = [];
    let text = TEXT;

    const openNote = (): FakePreview => {
        previews.splice(0).forEach(closePreview);
        const preview = new FakePreview(true, isEmbedded);
        Object.assign(preview.app.workspace, { getActiveFile: () => ({ path: 'note.md' }) });
        Object.assign(preview.app.vault, { cachedRead: () => Promise.resolve(text) });
        document.body.append(preview.container.parentElement as HTMLElement);
        previews.push(preview);
        return preview;
    };
    const closePreview = (preview: FakePreview): void => {
        preview.unload();
        preview.container.parentElement?.remove();
    };
    const show = async (preview: FakePreview, newText: string, sections: SectionInput[]): Promise<void> => {
        text = newText;
        preview.render(text, sections);
        await waitForProcessing();
    };
    const getContent = ({ container }: FakePreview): string[] =>
        Array.from(container.children, ({ textContent }) => textContent ?? '');

    afterEach(() => {
        previews.splice(0).forEach(closePreview);
        pluginStateManager.clearAllStates();
    });

    it('do not take the content before them', async () => {
        const preview = openNote();
        await show(preview, TEXT, SECTIONS);
        expect(getContent(preview)).toEqual(['before', 'Noteinside', '']);

        await show(preview, TEXT.replace('before', 'changed'), [['<p>changed</p>', 0], ...SECTIONS.slice(1)]);
        expect(getContent(preview)).toEqual(['changed', 'Noteinside', '']);

        await show(preview, `${TEXT}\nadded\n`, [...SECTIONS, ['<p>added</p>', 6]]);
        expect(getContent(preview)).toEqual(['before', 'Noteinsideadded', '', '']);
    });

    it('do not take the content before them while they are not in the document', async () => {
        const preview = openNote();
        await show(preview, TEXT, SECTIONS);
        // Obsidian removes sections which are far from the visible part of a note.
        preview.container.children[1].remove();
        await show(preview, TEXT.replace('before', 'changed'), [['<p>changed</p>', 0], ...SECTIONS.slice(1)]);

        expect(getContent(preview)).toEqual(['changed', 'Noteinside', '']);
    });

    it('show all of their content when the note is opened again', async () => {
        await show(openNote(), TEXT, SECTIONS);
        const preview = openNote();
        await show(preview, TEXT, SECTIONS);

        expect(getContent(preview)).toEqual(['before', 'Noteinside', '']);
    });
});
