import { App, Keymap } from 'obsidian';

import { isInCellEditor } from './cellEditorHost';

const INTERACTIVE_CONTENT = 'a, button, input, summary, audio, video';

/**
 * Handle a click on content which stands in for source text. Nothing moves until
 * the button is released, as Obsidian holds back its own updates until then.
 */
export function addSourceClick(
    element: HTMLElement,
    handleClick: (event: MouseEvent, target: HTMLElement) => void
): void {
    const isSourceClick = (event: MouseEvent): boolean =>
        event.button === 0 && !isInCellEditor(event.target) &&
        !(event.target as HTMLElement).closest(INTERACTIVE_CONTENT);

    element.addEventListener('mousedown', event => {
        if (isSourceClick(event)) {
            event.preventDefault();
            event.stopPropagation();
        }
    });
    element.addEventListener('click', event => {
        if (isSourceClick(event)) {
            handleClick(event, event.target as HTMLElement);
        }
    });
}

/** Rendered links are outside the editor's own link handling. */
export function addTableLinks(element: HTMLElement, app: App | undefined, sourcePath: string): void {
    const getInternalLink = (event: Event): HTMLElement | null => isInCellEditor(event.target)
        ? null
        : (event.target as HTMLElement).closest<HTMLElement>('a.internal-link');

    element.addEventListener('click', event => {
        const link = getInternalLink(event);
        const target = link?.getAttribute('data-href') ?? link?.getAttribute('href');
        if (!app || !target) {
            return;
        }
        event.preventDefault();
        void app.workspace.openLinkText(target, sourcePath, Keymap.isModEvent(event));
    });
    element.addEventListener('mouseover', event => {
        const link = getInternalLink(event);
        const target = link?.getAttribute('data-href') ?? link?.getAttribute('href');
        if (!app || !link || !target) {
            return;
        }
        app.workspace.trigger('hover-link', {
            event,
            source: 'editor',
            hoverParent: element,
            targetEl: link,
            linktext: target,
            sourcePath
        });
    });
}
