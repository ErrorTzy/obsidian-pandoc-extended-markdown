import type { PanelCollectionOptions, PanelItemSpec } from './modules/PanelTypes';

import { createPanelButton, createPanelElement } from './panelElements';
import { PanelItemView, getPanelContentKey, getPanelIdentityKey } from './PanelItemView';

export type { PanelCollectionOptions, PanelIdentityPart, PanelItemSpec } from './modules/PanelTypes';

/** Long collections are rendered in steps, so that typing goes on while they are. */
const MIN_FIRST_STEP_ITEMS = 100;
const MIN_STEP_ITEMS = 20;
const MAX_STEP_MS = 20;

let collectionId = 0;

/** Renders and controls one accessible, responsive panel item collection. */
export class StructuredPanelCollection {
    /** The item of each spec, or undefined until it is rendered. */
    private items: Array<PanelItemView | undefined> = [];
    private rendering: Array<Promise<void>> = [];
    private pendingStep: number | null = null;
    private observer: ResizeObserver | null = null;
    private createdItems = 0;
    private readonly id = ++collectionId;
    private readonly section = createPanelElement('section', 'pem-panel-collection');
    private readonly heading = createPanelElement('h2', 'pem-panel-collection-heading');
    private readonly list = createPanelElement('ol', 'pem-panel-item-list');
    private readonly empty = createPanelElement('div', 'pem-panel-empty');
    private readonly bulkActions = createPanelElement('div', 'pem-panel-bulk-actions');
    private readonly expandAllButton = createPanelButton('Expand all', 'pem-panel-expand-all', () =>
        this.setAllExpanded(true));
    private readonly collapseAllButton = createPanelButton('Collapse all', 'pem-panel-collapse-all', () =>
        this.setAllExpanded(false));

    constructor(
        private readonly host: HTMLElement,
        private options: PanelCollectionOptions,
        private readonly abortSignal: AbortSignal
    ) {}

    render(): void {
        const { containerClassName, emptyClassName } = this.options;
        if (containerClassName) {
            this.section.classList.add(containerClassName);
        }
        if (emptyClassName) {
            this.empty.classList.add(emptyClassName);
        }
        this.heading.id = `pem-panel-heading-${this.id}`;
        this.section.setAttribute('aria-labelledby', this.heading.id);
        this.bulkActions.hidden = true;
        this.bulkActions.append(this.expandAllButton, this.collapseAllButton);
        const header = createPanelElement('header', 'pem-panel-collection-header');
        header.append(this.heading, this.bulkActions);
        this.section.append(header);
        this.host.append(this.section);

        this.abortSignal.addEventListener('abort', () => this.destroy(), { once: true });
        this.showItems();
    }

    /** Show other items. Those which render the same content as before keep their elements. */
    update(options: PanelCollectionOptions): void {
        this.options = options;
        this.showItems();
    }

    private get renderedItems(): PanelItemView[] {
        return this.items.filter(item => item !== undefined);
    }

    private showItems(): void {
        const { title, items: specs, emptyMessage } = this.options;
        this.cancelPendingStep();
        this.pruneExpansionState();
        this.heading.textContent = `${title} · ${specs.length}`;
        this.empty.textContent = emptyMessage ?? '';
        const content = specs.length > 0 ? this.list : emptyMessage ? this.empty : null;
        [this.list, this.empty].filter(element => element !== content).forEach(element => element.remove());
        if (content && content.parentElement !== this.section) {
            this.section.append(content);
        }

        this.keepItems(specs);
        this.renderMissingItems(0);
    }

    /** Remove all items which are no longer shown, and put the others into their new order. */
    private keepItems(specs: PanelItemSpec[]): void {
        const kept = matchItems(this.renderedItems, specs);
        const shown = new Set(kept);
        this.renderedItems.filter(item => !shown.has(item)).forEach(item => item.destroy());
        this.items = kept;

        let next = this.list.firstElementChild;
        kept.forEach((item, index) => {
            if (!item) {
                return;
            }
            if (item.element === next) {
                next = next.nextElementSibling;
            } else {
                this.list.insertBefore(item.element, next);
            }
            this.rendering.push(item.update(specs[index]));
            item.setExpanded(this.options.expandedKeys.has(item.key));
        });
    }

    private renderMissingItems(start: number): void {
        const { items: specs } = this.options;
        const stepStart = performance.now();
        const minItems = start === 0 ? MIN_FIRST_STEP_ITEMS : MIN_STEP_ITEMS;
        let rendered = 0;
        for (let index = start; index < specs.length; index++) {
            if (this.items[index]) {
                continue;
            }
            if (rendered >= minItems && performance.now() - stepStart > MAX_STEP_MS) {
                this.pendingStep = window.setTimeout(() => {
                    this.pendingStep = null;
                    this.renderMissingItems(index);
                }, 0);
                return;
            }
            this.renderItem(specs[index], index);
            rendered++;
        }
        this.finishRendering();
    }

    private renderItem(spec: PanelItemSpec, index: number): void {
        const item = new PanelItemView(spec, `pem-panel-item-${this.id}-${this.createdItems++}`, key => {
            this.setExpanded([key], !this.options.expandedKeys.has(key));
        });
        this.items[index] = item;
        const previous = this.items[index - 1];
        if (previous) {
            previous.element.after(item.element);
        } else {
            this.list.prepend(item.element);
        }
        item.setExpanded(this.options.expandedKeys.has(item.key));
        this.rendering.push(item.render());
    }

    private finishRendering(): void {
        const { rendering } = this;
        this.rendering = [];
        void Promise.allSettled(rendering).then(() => {
            if (!this.abortSignal.aborted && this.pendingStep === null) {
                this.trackOverflow();
            }
        });
    }

    private trackOverflow(): void {
        if (typeof ResizeObserver === 'undefined') {
            this.renderedItems.forEach(item => item.overflow = true);
            this.showOverflow();
            return;
        }
        if (!this.observer && this.items.length > 0) {
            this.observer = new ResizeObserver(() => this.measureOverflow());
            this.observer.observe(this.section);
        }
        this.measureOverflow();
    }

    /** Change all items before measuring any, as the browser lays them out again in between. */
    private measureOverflow(): void {
        if (this.pendingStep !== null) {
            return;
        }
        const items = this.renderedItems;
        const expanded = items.filter(item => this.options.expandedKeys.has(item.key));
        expanded.forEach(item => item.setMeasuring(true));
        items.forEach(item => item.measureOverflow());
        expanded.forEach(item => item.setMeasuring(false));
        this.showOverflow();
    }

    private showOverflow(): void {
        const items = this.renderedItems;
        items.forEach(item => item.showOverflow());
        this.bulkActions.hidden = !items.some(item => item.overflow);
        this.updateExpandedState();
    }

    private setAllExpanded(isExpanded: boolean): void {
        this.setExpanded(this.renderedItems.filter(item => item.overflow).map(item => item.key), isExpanded);
    }

    private setExpanded(keys: string[], isExpanded: boolean): void {
        const { expandedKeys } = this.options;
        keys.forEach(key => {
            if (isExpanded) {
                expandedKeys.add(key);
            } else {
                expandedKeys.delete(key);
            }
        });
        this.updateExpandedState();
    }

    private updateExpandedState(): void {
        const { expandedKeys } = this.options;
        this.renderedItems.forEach(item => item.setExpanded(expandedKeys.has(item.key)));
        const overflowing = this.renderedItems.filter(item => item.overflow);
        const expandedCount = overflowing.filter(item => expandedKeys.has(item.key)).length;
        this.expandAllButton.disabled = expandedCount === overflowing.length;
        this.collapseAllButton.disabled = expandedCount === 0;
    }

    private pruneExpansionState(): void {
        const currentKeys = new Set(this.options.items.map(item => item.key));
        for (const key of this.options.expandedKeys) {
            if (!currentKeys.has(key)) {
                this.options.expandedKeys.delete(key);
            }
        }
    }

    private cancelPendingStep(): void {
        if (this.pendingStep !== null) {
            window.clearTimeout(this.pendingStep);
            this.pendingStep = null;
        }
    }

    private destroy(): void {
        this.cancelPendingStep();
        this.observer?.disconnect();
        this.observer = null;
        this.renderedItems.forEach(item => item.destroy());
        this.items = [];
        this.section.remove();
    }
}

/**
 * Find an item with the content of each spec. Those with the same name come first, so that
 * among items with the same content, the others keep theirs when one is removed.
 */
function matchItems(items: PanelItemView[], specs: PanelItemSpec[]): Array<PanelItemView | undefined> {
    const byIdentity = groupItems(items, item => `${item.identityKey}${item.contentKey}`);
    const matched = specs.map(spec => takeItem(byIdentity, `${getPanelIdentityKey(spec)}${getPanelContentKey(spec)}`));
    const used = new Set(matched);
    const byContent = groupItems(items.filter(item => !used.has(item)), item => item.contentKey);
    return matched.map((item, index) => item ?? takeItem(byContent, getPanelContentKey(specs[index])));
}

/** Group items by a key, each group from last to first. Items without content key are not shared. */
function groupItems(
    items: PanelItemView[],
    getKey: (item: PanelItemView) => string | null
): Map<string, PanelItemView[]> {
    const groups = new Map<string, PanelItemView[]>();
    [...items].reverse().filter(item => item.contentKey !== null).forEach(item => {
        const key = getKey(item) ?? '';
        const group = groups.get(key);
        if (group) {
            group.push(item);
        } else {
            groups.set(key, [item]);
        }
    });
    return groups;
}

function takeItem(groups: Map<string, PanelItemView[]>, key: string | null): PanelItemView | undefined {
    return key === null ? undefined : groups.get(key)?.pop();
}
