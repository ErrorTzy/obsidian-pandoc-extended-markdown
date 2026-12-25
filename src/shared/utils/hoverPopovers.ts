import { MarkdownRenderer, Component, App } from 'obsidian';

import { CSS_CLASSES, UI_CONSTANTS } from '../../core/constants';

import { ReferenceContext, replaceReferences } from '../rendering/references';
import { handleError } from './errorHandler';

interface HoverState {
    hoverPopover: HTMLElement | null;
    isMouseOverElement: boolean;
    isMouseOverPopover: boolean;
    cleanupTimeout: number | null;
    /** Removes the listeners of the popover. */
    popoverController: AbortController | null;
    /** Counts the renderings, of which only the last one may be shown. */
    renderingGeneration: number;
}

function createHoverState(): HoverState {
    return {
        hoverPopover: null,
        isMouseOverElement: false,
        isMouseOverPopover: false,
        cleanupTimeout: null,
        popoverController: null,
        renderingGeneration: 0
    };
}

function clearCleanupTimeout(state: HoverState): void {
    if (state.cleanupTimeout) {
        window.clearTimeout(state.cleanupTimeout);
        state.cleanupTimeout = null;
    }
}

function removePopover(state: HoverState): void {
    clearCleanupTimeout(state);
    state.popoverController?.abort();
    state.popoverController = null;
    state.hoverPopover?.remove();
    state.hoverPopover = null;
}

function scheduleRemoval(state: HoverState, remove: () => void): void {
    clearCleanupTimeout(state);
    state.cleanupTimeout = window.setTimeout(() => {
        if (!state.isMouseOverElement && !state.isMouseOverPopover) {
            remove();
        }
    }, UI_CONSTANTS.HOVER_CLEANUP_DELAY_MS);
}

/** Remove the popover, and do not show one which is still rendered. */
function dismissPopover(state: HoverState, remove: () => void): void {
    state.isMouseOverElement = false;
    state.isMouseOverPopover = false;
    remove();
}

function positionPopover(popoverElement: HTMLElement, referenceElement: HTMLElement): void {
    const elementRect = referenceElement.getBoundingClientRect();
    popoverElement.style.left = `${elementRect.left}px`;
    popoverElement.style.top = `${elementRect.bottom + UI_CONSTANTS.HOVER_OFFSET_BOTTOM}px`;

    // Adjust if goes off screen
    const popoverRect = popoverElement.getBoundingClientRect();
    if (popoverRect.right > window.innerWidth) {
        popoverElement.style.left = `${window.innerWidth - popoverRect.width - UI_CONSTANTS.HOVER_OFFSET_HORIZONTAL}px`;
    }
    if (popoverRect.bottom > window.innerHeight) {
        popoverElement.style.top = `${elementRect.top - popoverRect.height - UI_CONSTANTS.HOVER_OFFSET_TOP}px`;
    }
}

function attachPopoverListeners(
    popoverElement: HTMLElement,
    state: HoverState,
    remove: () => void
): void {
    state.popoverController = new AbortController();
    const { signal } = state.popoverController;

    popoverElement.addEventListener('mouseenter', () => {
        clearCleanupTimeout(state);
        state.isMouseOverPopover = true;
    }, { signal });

    popoverElement.addEventListener('mouseleave', () => {
        state.isMouseOverPopover = false;
        scheduleRemoval(state, remove);
    }, { signal });

    popoverElement.addEventListener('click', () => {
        dismissPopover(state, remove);
    }, { signal });

    document.addEventListener('pointerdown', (event) => {
        const target = event.target;
        if (target instanceof Node && popoverElement.contains(target)) {
            return;
        }
        dismissPopover(state, remove);
    }, { signal });

    document.addEventListener('click', () => {
        dismissPopover(state, remove);
    }, { signal });
}

/**
 * Show rendered Markdown next to an element while the pointer is on one of the two.
 *
 * @param context Resolves the references in the content
 * @param abortSignal Ends the preview, together with its listeners
 */
export function setupRenderedHoverPreview(
    element: HTMLElement,
    content: string,
    app: App,
    component: Component,
    context?: ReferenceContext,
    abortSignal?: AbortSignal
): void {
    const state = createHoverState();
    const remove = () => removePopover(state);
    const dismiss = () => dismissPopover(state, remove);

    const show = async (): Promise<void> => {
        state.isMouseOverElement = true;
        const generation = ++state.renderingGeneration;
        remove();

        const popover = document.createElement('div');
        popover.classList.add(CSS_CLASSES.HOVER_POPOVER, CSS_CLASSES.HOVER_POPOVER_CONTENT);
        try {
            const markdown = context ? replaceReferences(content, context) : content;
            await MarkdownRenderer.render(app, markdown, popover, '', component);
        } catch (error) {
            handleError(error, 'Show hover preview');
            return;
        }
        if (generation !== state.renderingGeneration || !state.isMouseOverElement) {
            return;
        }

        document.body.appendChild(popover);
        positionPopover(popover, element);
        state.hoverPopover = popover;
        attachPopoverListeners(popover, state, remove);
    };

    abortSignal?.addEventListener('abort', dismiss, { once: true });
    element.addEventListener('mouseenter', () => { void show(); }, { signal: abortSignal });
    element.addEventListener('mouseleave', () => {
        state.isMouseOverElement = false;
        scheduleRemoval(state, remove);
    }, { signal: abortSignal });
    element.addEventListener('click', dismiss, { signal: abortSignal });
}
