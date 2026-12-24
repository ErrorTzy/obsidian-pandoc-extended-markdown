import { Component } from 'obsidian';

import type { PanelIdentityPart, PanelItemSpec } from './modules/PanelTypes';

import { createPanelButton, createPanelElement } from './panelElements';

/** Shows one item of a panel. It is kept for as long as an item renders the same content. */
export class PanelItemView {
    readonly element = createPanelElement('li', 'pem-panel-list-item');
    overflow = false;

    private readonly article = createPanelElement('article', 'pem-panel-item');
    private readonly identity = createPanelElement('div', 'pem-panel-item-identity');
    private readonly preview = createPanelElement('div', 'pem-panel-item-preview is-collapsed');
    private readonly toggle: HTMLButtonElement;
    private readonly contentLifetime = new Component();
    private identityLifetime = new Component();
    private isExpanded = false;

    constructor(private spec: PanelItemSpec, bodyId: string, onToggle: (key: string) => void) {
        this.preview.id = bodyId;
        addClass(this.article, spec.rowClassName);
        addClass(this.preview, spec.contentClassName);
        this.toggle = createPanelButton('Show more⌄', 'pem-panel-item-toggle', () => onToggle(this.key));
        this.toggle.setAttribute('aria-controls', bodyId);
        this.toggle.setAttribute('aria-expanded', 'false');
        this.toggle.setAttribute('aria-label', 'Expand item');
        this.toggle.hidden = true;
        if (spec.onContentActivate) {
            this.setupContentNavigation();
        }
        this.updateLabels();

        const body = createPanelElement('div', 'pem-panel-item-body');
        body.append(this.preview, this.toggle);
        this.article.append(this.identity, body);
        this.element.append(this.article);
    }

    get key(): string {
        return this.spec.key;
    }

    /** Text which is the same for all items whose rendered content can be shared. */
    get contentKey(): string | null {
        return getPanelContentKey(this.spec);
    }

    get identityKey(): string {
        return getPanelIdentityKey(this.spec);
    }

    async render(): Promise<void> {
        this.contentLifetime.load();
        await Promise.all([
            this.spec.renderContent(this.preview, this.contentLifetime),
            this.renderIdentity()
        ]);
    }

    /** Show another item with the same content, whose name or source position may differ. */
    async update(spec: PanelItemSpec): Promise<void> {
        const isSameIdentity = this.identityKey === getPanelIdentityKey(spec);
        this.spec = spec;
        this.updateLabels();
        if (!isSameIdentity) {
            await this.renderIdentity();
        }
    }

    setExpanded(isExpanded: boolean): void {
        if (isExpanded === this.isExpanded) {
            return;
        }
        this.isExpanded = isExpanded;
        this.article.classList.toggle('is-expanded', isExpanded);
        this.preview.classList.toggle('is-collapsed', !isExpanded);
        this.toggle.setAttribute('aria-expanded', String(isExpanded));
        this.toggle.textContent = isExpanded ? 'Show less⌃' : 'Show more⌄';
        this.toggle.setAttribute('aria-label', `${isExpanded ? 'Collapse' : 'Expand'} item`);
    }

    /** Collapse the content of an expanded item until its overflow is measured. */
    setMeasuring(isMeasuring: boolean): void {
        this.preview.classList.toggle('is-collapsed', isMeasuring || !this.isExpanded);
    }

    measureOverflow(): void {
        this.overflow = this.preview.scrollHeight > this.preview.clientHeight + 1;
    }

    showOverflow(): void {
        this.preview.classList.toggle('is-overflowing', this.overflow);
        if (this.toggle.hidden === this.overflow) {
            this.toggle.hidden = !this.overflow;
        }
    }

    destroy(): void {
        this.contentLifetime.unload();
        this.identityLifetime.unload();
        this.element.remove();
    }

    private updateLabels(): void {
        this.article.dataset.panelItemKey = this.key;
        if (this.spec.onContentActivate) {
            this.preview.setAttribute('aria-label', this.spec.navigationLabel ?? 'Go to source');
        }
    }

    private setupContentNavigation(): void {
        this.preview.classList.add('pem-panel-item-navigable');
        this.preview.tabIndex = 0;
        this.preview.setAttribute('role', 'link');
        this.preview.addEventListener('click', () => this.spec.onContentActivate?.());
        this.preview.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                this.spec.onContentActivate?.();
            }
        });
    }

    private async renderIdentity(): Promise<void> {
        this.identityLifetime.unload();
        this.identityLifetime = new Component();
        this.identityLifetime.load();
        this.identity.replaceChildren();
        await Promise.all(this.spec.identityParts.map((part, index) => this.renderIdentityPart(part, index)));
    }

    private async renderIdentityPart(part: PanelIdentityPart, index: number): Promise<void> {
        const className = `pem-panel-identity-part pem-panel-identity-${part.kind ?? 'text'}`;
        const element = part.onActivate
            ? createPanelButton(part.text, className, () => this.spec.identityParts[index].onActivate?.())
            : createPanelElement('span', className);

        if (!part.onActivate) {
            element.textContent = part.text;
        } else if (part.actionLabel) {
            element.setAttribute('aria-label', part.actionLabel);
        }
        addClass(element, part.className);
        this.identity.append(element);
        if (part.render) {
            element.textContent = '';
            await part.render(element, this.identityLifetime);
        }
    }
}

export function getPanelContentKey(spec: PanelItemSpec): string | null {
    return spec.renderedText === undefined
        ? null
        : JSON.stringify([spec.renderedText, spec.rowClassName, spec.contentClassName, !spec.onContentActivate]);
}

export function getPanelIdentityKey(spec: PanelItemSpec): string {
    return JSON.stringify(spec.identityParts.map(part =>
        [part.text, part.renderedText, part.kind, part.className, part.actionLabel, !part.onActivate]));
}

function addClass(element: HTMLElement, className: string | undefined): void {
    if (className) {
        element.classList.add(className);
    }
}
