import { Component, MarkdownView } from 'obsidian';

import { PandocExtendedMarkdownPlugin } from '../../../core/main';

export interface PanelModule {
    id: string;
    displayName: string;
    icon: string;
    isActive: boolean;
    
    onActivate(containerEl: HTMLElement, activeView: MarkdownView | null): void;
    onDeactivate(): void;
    onUpdate(activeView: MarkdownView | null): void;
    shouldUpdate(): boolean;
    destroy(): void;
}

export interface PanelModuleConstructor {
    new(plugin: PandocExtendedMarkdownPlugin): PanelModule;
}

export interface PanelTabInfo {
    id: string;
    displayName: string;
    icon: string;
    module: PanelModule;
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
