import { Component } from 'obsidian';

import type { PandocTableContent } from '../../shared/tables/types';
import type { TableRenderContext } from '../../shared/rendering/tableContentRenderer';

import { CSS_CLASSES } from '../../core/constants';

import { createExampleFragment } from '../../shared/rendering/fragmentExamples';
import { TableContentRenderer } from '../../shared/rendering/tableContentRenderer';

interface CellContent {
    /** Identifies everything which affects the rendered content. */
    key: string;
    content: PandocTableContent;
    context: TableRenderContext;
}

/** The element of a cell or caption, whose content makes way for an editor. */
export class TableCellView {
    /** Holds the rendered content while the cell is edited. */
    private wrapper: HTMLElement | null = null;
    private latest: CellContent | null = null;
    private renderedKey: string | null = null;
    private component: Component | null = null;

    constructor(
        readonly element: HTMLElement,
        private readonly parent: Component,
        private readonly onRendered: () => void
    ) {}

    /** The rendered content as one element, which the cell editor hides. */
    get contentElement(): HTMLElement {
        if (!this.wrapper) {
            this.wrapper = document.createElement('div');
            this.wrapper.append(...Array.from(this.element.childNodes));
            this.element.appendChild(this.wrapper);
        }
        return this.wrapper;
    }

    /** Show new content, or keep it until the cell is no longer edited. */
    update(content: CellContent): void {
        this.latest = content;
        if (!this.wrapper) {
            this.render();
        }
    }

    startEditing(): void {
        this.element.classList.add(CSS_CLASSES.TABLE_CELL_EDITING);
    }

    finishEditing(): void {
        this.element.classList.remove(CSS_CLASSES.TABLE_CELL_EDITING);
        if (this.wrapper) {
            this.wrapper.replaceWith(...Array.from(this.wrapper.childNodes));
            this.wrapper = null;
        }
        this.render();
    }

    /** Keep the size of the cell while its content is exchanged. */
    lockDimensions(): void {
        const { style } = this.element;
        const { width, height } = this.element.getBoundingClientRect();
        style.width = `${width}px`;
        style.height = `${height}px`;
        window.setTimeout(() => {
            style.removeProperty('width');
            style.removeProperty('height');
        });
    }

    private render(): void {
        if (!this.latest || this.latest.key === this.renderedKey) {
            return;
        }
        const { key, content, context } = this.latest;
        this.renderedKey = key;
        if (this.component) {
            this.parent.removeChild(this.component);
        }
        const component = this.parent.addChild(new Component());
        this.component = component;
        const isCurrent = (): boolean => this.component === component && !this.wrapper;
        new TableContentRenderer(context, component, {
            createTarget: () => context.examples
                ? createExampleFragment(context.examples)
                : document.createElement('div'),
            isCurrent: () => {
                if (isCurrent()) {
                    return true;
                }
                // Opening the cell discarded this content, so it is rendered again afterwards.
                if (this.component === component) {
                    this.renderedKey = null;
                }
                return false;
            },
            onRendered: this.onRendered
        }).render(this.element, content);
    }
}
