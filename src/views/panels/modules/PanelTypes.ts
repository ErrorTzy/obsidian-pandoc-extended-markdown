import type { Component } from 'obsidian';

import type { BasePanelModule } from './BasePanelModule';

export interface PanelTabInfo {
    id: string;
    displayName: string;
    icon: string;
    module: BasePanelModule;
}

export type PanelIdentityKind = 'title' | 'token' | 'text';

export interface PanelIdentityPart {
    text: string;
    kind?: PanelIdentityKind;
    className?: string;
    actionLabel?: string;
    onActivate?: () => void;
    /** What `render` shows, if it differs from the text. */
    renderedText?: string;
    render?: (element: HTMLElement, component: Component) => void | Promise<void>;
}

export interface PanelItemSpec {
    /** Tells the item apart from the others when the note changes. */
    key: string;
    identityParts: PanelIdentityPart[];
    /**
     * Everything the content depends on. An item keeps its rendered content for as long as
     * this stays the same, and is always rendered again without it.
     */
    renderedText?: string;
    /** The component is unloaded once the rendered content is no longer shown. */
    renderContent: (element: HTMLElement, component: Component) => void | Promise<void>;
    rowClassName?: string;
    contentClassName?: string;
    navigationLabel?: string;
    onContentActivate?: () => void;
}

export interface PanelCollectionOptions {
    title: string;
    items: PanelItemSpec[];
    expandedKeys: Set<string>;
    containerClassName?: string;
    emptyClassName?: string;
    emptyMessage?: string;
}
