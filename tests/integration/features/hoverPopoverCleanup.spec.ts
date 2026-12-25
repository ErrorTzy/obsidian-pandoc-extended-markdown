import { App, Component, MarkdownRenderer } from 'obsidian';

import { setupRenderedHoverPreview } from '../../../src/shared/rendering/hoverPopovers';

jest.mock('obsidian');

const REMOVAL_DELAY_MS = 100;

describe('hover previews', () => {
    let element: HTMLElement;
    let controller: AbortController;
    /** Finishes the rendering of each preview, in the order in which they were started. */
    let finishRendering: Array<() => void>;

    const getPopovers = (): HTMLElement[] =>
        Array.from(document.querySelectorAll<HTMLElement>('.pem-hover-popover'));
    const dispatch = (type: string, target: EventTarget = element): boolean =>
        target.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    /** Finish rendering, and wait until the popover is shown. */
    const finish = async (index = 0): Promise<void> => {
        finishRendering[index]();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
    };
    const show = async (): Promise<void> => {
        dispatch('mouseenter');
        await finish();
    };

    beforeEach(() => {
        jest.useFakeTimers();
        finishRendering = [];
        jest.spyOn(MarkdownRenderer, 'render').mockImplementation((_app, markdown, target) => {
            target.textContent = markdown;
            return new Promise(resolve => finishRendering.push(resolve));
        });
        element = document.body.appendChild(document.createElement('span'));
        controller = new AbortController();
        setupRenderedHoverPreview(
            element, 'text', {} as App, {} as Component, undefined, controller.signal);
    });

    afterEach(() => {
        controller.abort();
        document.body.replaceChildren();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('shows the rendered text while the pointer is on the element or the preview', async () => {
        await show();
        expect(getPopovers().map(({ textContent }) => textContent)).toEqual(['text']);

        dispatch('mouseleave');
        dispatch('mouseenter', getPopovers()[0]);
        jest.advanceTimersByTime(REMOVAL_DELAY_MS);
        expect(getPopovers()).toHaveLength(1);

        dispatch('mouseleave', getPopovers()[0]);
        jest.advanceTimersByTime(REMOVAL_DELAY_MS);
        expect(getPopovers()).toEqual([]);
    });

    it.each<[string, () => unknown]>([
        ['a click on the element', () => dispatch('click')],
        ['a click on the preview', () => dispatch('click', getPopovers()[0])],
        ['a click elsewhere', () => dispatch('click', document.body)],
        ['a press elsewhere', () => dispatch('pointerdown', document.body)],
        ['the removal of the element', () => controller.abort()]
    ])('removes the preview at once after %s', async (_name, act) => {
        await show();
        act();
        expect(getPopovers()).toEqual([]);
    });

    it.each<[string, () => unknown]>([
        ['the pointer leaves', () => dispatch('mouseleave')],
        ['the element is clicked', () => dispatch('click')],
        ['the element is removed', () => controller.abort()]
    ])('shows nothing if %s while it is rendered', async (_name, act) => {
        dispatch('mouseenter');
        act();
        await finish();
        expect(getPopovers()).toEqual([]);
    });

    it('only shows the latest preview if the pointer comes back', async () => {
        dispatch('mouseenter');
        dispatch('mouseleave');
        dispatch('mouseenter');
        await finish(1);
        await finish(0);
        expect(getPopovers()).toHaveLength(1);

        dispatch('mouseenter');
        expect(getPopovers()).toEqual([]);
        await finish(2);
        expect(getPopovers()).toHaveLength(1);
    });
});
