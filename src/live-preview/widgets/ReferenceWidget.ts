import type { App, Component } from 'obsidian';
import type { ReferenceContext } from '../../shared/rendering/references';

import { setupRenderedHoverPreview } from '../../shared/rendering/hoverPopovers';
import { BaseWidget } from './BaseWidget';
import { createElement } from './elements';

/** What the previews of references need to render Markdown. */
export interface PreviewContext {
    app: App;
    component: Component;
    /** Resolves the references in the previews. */
    references: ReferenceContext;
}

interface ReferenceAppearance {
    className: string;
    /** Names what is referred to, for tests and styles. */
    dataset?: Record<string, string>;
}

/** The widget which is destroyed can be a later one that is equal to the one which made the element. */
const previews = new WeakMap<HTMLElement, AbortController>();

/** A reference to an item or a div, whose content is shown while the pointer is on it. */
export class ReferenceWidget extends BaseWidget {
    constructor(
        private readonly text: string,
        /** The Markdown for the preview, which is empty if there is none. */
        private readonly content: string,
        private readonly appearance: ReferenceAppearance,
        private readonly context: PreviewContext
    ) {
        super();
    }

    protected render(): HTMLElement {
        const element = createElement('span', this.appearance.className, this.text);
        Object.assign(element.dataset, this.appearance.dataset);
        if (this.content) {
            const { app, component, references } = this.context;
            const preview = new AbortController();
            previews.set(element, preview);
            setupRenderedHoverPreview(element, this.content, app, component, references, preview.signal);
        }
        return element;
    }

    destroy(element: HTMLElement): void {
        previews.get(element)?.abort();
    }

    eq(other: ReferenceWidget): boolean {
        return other.text === this.text &&
            other.content === this.content &&
            JSON.stringify(other.appearance) === JSON.stringify(this.appearance) &&
            other.context.references === this.context.references;
    }
}
