import { App, MarkdownRenderChild } from 'obsidian';

import { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';

import {
    hasDefinitionLists,
    normalizeExistingDefinitionLists,
    normalizeExistingDefinitionListsWithHost,
    removeDefinitionLists
} from '../../features/definition-lists/normalizer';
import { findPreviewRenderer } from '../../utils/previewSections';
import { TimeBudget } from '../../utils/timeBudget';
import { readFullSourceText } from '../sourceText';
import { BlockDomProcessor, ReadingModeContext } from '../types';

const DEFINITION_LIST_SELECTOR = 'dl.pem-definition-list';
const DOM_SETTLED_FRAME_COUNT = 2;
const DOM_SETTLED_FALLBACK_MS = 500;
const MIN_HEIGHT_CSS_PROPERTY = 'min-height';
const rootControllers = new WeakMap<HTMLElement, DefinitionListReconciliationController>();

export class DefinitionListNormalizationProcessor implements BlockDomProcessor {
    name = 'definition-list-normalization';
    phase = 'block' as const;
    priority = 40;

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableDefinitionLists !== false;
    }

    process(context: ReadingModeContext): void {
        const definitionRoot = getDefinitionListNormalizationRoot(context.element);
        if (!context.app) {
            normalizeExistingDefinitionLists(
                definitionRoot,
                context.postProcessorContext,
                context.config,
                context.renderContext
            );
            runAfterDomSettles(definitionRoot, () => {
                normalizeExistingDefinitionLists(
                    definitionRoot,
                    context.postProcessorContext,
                    context.config,
                    context.renderContext
                );
            });
            return;
        }

        const controller = getDefinitionListReconciliationController(definitionRoot, context);
        void controller?.start();
    }
}

function runAfterDomSettles(root: HTMLElement, callback: () => void): void {
    const canObserveDom = typeof MutationObserver !== 'undefined' &&
        typeof window.requestAnimationFrame === 'function';

    if (!canObserveDom) {
        window.setTimeout(callback, 0);
        return;
    }

    let settledFrames = 0;
    let frameId: number | null = null;
    let fallbackId: number | null = null;
    let completed = false;

    const complete = () => {
        if (completed) {
            return;
        }
        completed = true;
        observer.disconnect();
        if (frameId !== null) {
            window.cancelAnimationFrame(frameId);
        }
        if (fallbackId !== null) {
            window.clearTimeout(fallbackId);
        }
        callback();
    };

    const scheduleFrame = () => {
        if (frameId !== null || completed) {
            return;
        }

        frameId = window.requestAnimationFrame(() => {
            frameId = null;
            settledFrames++;
            if (settledFrames >= DOM_SETTLED_FRAME_COUNT) {
                complete();
                return;
            }
            scheduleFrame();
        });
    };

    const observer = new MutationObserver(() => {
        settledFrames = 0;
        scheduleFrame();
    });

    observer.observe(root, {
        childList: true,
        subtree: true
    });
    fallbackId = window.setTimeout(complete, DOM_SETTLED_FALLBACK_MS);
    scheduleFrame();
}

function getDefinitionListNormalizationRoot(element: HTMLElement): HTMLElement {
    return element.closest('.markdown-preview-section') as HTMLElement ||
        element.closest('.el-p') as HTMLElement ||
        element;
}

function getDefinitionListObservationRoot(element: HTMLElement): HTMLElement {
    return element.closest('.markdown-embed') as HTMLElement || element;
}

/** Get the element which holds all sections of a preview, even while a section is detached. */
function getPreviewContainer({ postProcessorContext }: ReadingModeContext): HTMLElement | null {
    const { containerEl } = postProcessorContext as ExtendedPostProcessorContext;
    return containerEl?.classList.contains('markdown-preview-section') ? containerEl : null;
}

/**
 * All sections of a preview share one controller, which goes through the whole preview.
 * Returns null if the note has nothing to reconcile.
 */
function getDefinitionListReconciliationController(
    definitionRoot: HTMLElement,
    context: ReadingModeContext
): DefinitionListReconciliationController | null {
    const container = getPreviewContainer(context);
    const root = container ?? getDefinitionListObservationRoot(definitionRoot);
    const existing = rootControllers.get(root);
    if (existing) {
        existing.updateContext(context);
        return existing;
    }
    if (container && context.sectionInfo?.text &&
        !hasDefinitionLists(context.sectionInfo.text, context.config)) {
        return null;
    }

    const controller = new DefinitionListReconciliationController(root, context);
    rootControllers.set(root, controller);
    controller.registerLifecycle();
    return controller;
}

class DefinitionListReconciliationController {
    private context: ReadingModeContext;
    private observer: MutationObserver | null = null;
    private stopWaiting: (() => void) | null = null;
    private observedRoot: HTMLElement | null = null;
    private scheduled = false;
    private running = false;
    private pending = false;
    private settling = false;
    /** Whether the note may have definition lists, and the root is still in use. */
    private isNeeded = true;
    private isUnloaded = false;
    private generation = 0;
    private readonly budget = new TimeBudget();

    constructor(private readonly root: HTMLElement, context: ReadingModeContext) {
        this.context = context;
    }

    updateContext(context: ReadingModeContext): void {
        const isSameNote = isSameSource(this.context, context);
        this.context = context;
        if (!isSameNote) {
            this.generation++;
        }
    }

    /**
     * Reconcile now, and again after changes if the note has definition lists. Each cell of
     * a table has its own controller, so observing all of them for nothing takes long.
     */
    async start(): Promise<void> {
        if (this.budget.getPause() > 0) {
            this.schedule();
            return;
        }
        await this.reconcile();
        if (this.isNeeded) {
            this.reconcileWhenSettled();
        }
    }

    schedule(): void {
        if (this.scheduled) {
            return;
        }

        this.scheduled = true;
        const run = (): void => queueDefinitionListReconciliation(() => void this.reconcile());
        const pause = this.budget.getPause();
        if (pause > 0) {
            window.setTimeout(run, pause);
        } else {
            run();
        }
    }

    /** Reconcile once more after other processors, which may still change the content. */
    private reconcileWhenSettled(): void {
        if (this.settling) {
            return;
        }

        this.settling = true;
        runAfterDomSettles(this.root, () => {
            this.settling = false;
            void this.reconcile();
        });
    }

    stop(): void {
        this.observer?.disconnect();
        this.stopWaiting?.();
        this.observer = null;
        this.stopWaiting = null;
        this.observedRoot = null;
        this.scheduled = false;
    }

    async reconcile(): Promise<void> {
        this.scheduled = false;
        if (this.running) {
            this.pending = true;
            return;
        }

        this.running = true;
        const generation = this.generation;
        const context = this.context;
        const start = performance.now();
        try {
            this.observeCurrentRoot();
            const hasLists = await normalizeDefinitionRoot(
                this.root,
                context,
                () => this.generation === generation
            );
            this.isNeeded = hasLists && !this.isUnloaded;
            if (this.isNeeded) {
                this.observeCurrentRoot();
                this.observeConnectionIfDetached();
            } else {
                this.stop();
            }
        } finally {
            this.budget.spend(performance.now() - start);
            this.running = false;
            if (this.pending) {
                this.pending = false;
                this.schedule();
            }
        }
    }

    registerLifecycle(): void {
        if (typeof this.context.postProcessorContext.addChild !== 'function') {
            return;
        }

        this.context.postProcessorContext.addChild(createObserverRenderChild(this.root, () => {
            this.isUnloaded = true;
            this.stop();
            rootControllers.delete(this.root);
        }));
    }

    private observeCurrentRoot(): void {
        if (typeof MutationObserver === 'undefined') {
            return;
        }
        if (!this.observer || this.observedRoot !== this.resolveObservationRoot()) {
            this.observer?.disconnect();
            this.observedRoot = this.resolveObservationRoot();
            this.observer = new MutationObserver(() => this.schedule());
            this.observer.observe(this.observedRoot, {
                childList: true,
                subtree: true,
                characterData: true
            });
        }
    }

    private observeConnectionIfDetached(): void {
        if (typeof MutationObserver === 'undefined' || this.stopWaiting ||
            this.root.closest('.markdown-preview-section')) {
            return;
        }

        this.stopWaiting = waitForPreview(this.root, () => {
            this.stopWaiting = null;
            this.observeCurrentRoot();
            this.schedule();
        });
    }

    private resolveObservationRoot(): HTMLElement {
        return this.root.closest<HTMLElement>('.markdown-embed') ??
            this.root.closest<HTMLElement>('.markdown-preview-section') ??
            this.root;
    }
}

const waitingRoots = new Map<HTMLElement, () => void>();
let previewObserver: MutationObserver | null = null;

/**
 * Call back once an element is in a preview, and return a function which stops waiting.
 * All elements share one observer, as each one would get every change of the document.
 */
function waitForPreview(root: HTMLElement, callback: () => void): () => void {
    const stop = () => {
        waitingRoots.delete(root);
        if (waitingRoots.size === 0) {
            previewObserver?.disconnect();
            previewObserver = null;
        }
    };
    waitingRoots.set(root, () => {
        stop();
        callback();
    });
    if (!previewObserver) {
        previewObserver = new MutationObserver(() => {
            Array.from(waitingRoots)
                .filter(([waiting]) => waiting.closest('.markdown-preview-section'))
                .forEach(([, enterPreview]) => enterPreview());
        });
        previewObserver.observe(document.body, { childList: true, subtree: true });
    }
    return stop;
}

function isSameSource(first: ReadingModeContext, second: ReadingModeContext): boolean {
    return first.sourcePath === second.sourcePath &&
        first.sectionInfo?.text === second.sectionInfo?.text &&
        JSON.stringify(first.config) === JSON.stringify(second.config);
}

/** Normalize the lists of all previews in an element. Returns whether the note may have any. */
async function normalizeDefinitionRoot(
    definitionRoot: HTMLElement,
    context: ReadingModeContext,
    isCurrent: () => boolean
): Promise<boolean> {
    if (!isCurrent()) {
        return true;
    }
    if (!context.app) {
        getCurrentDefinitionRoots(definitionRoot).forEach(root => normalizeExistingDefinitionLists(
            root,
            context.postProcessorContext,
            context.config,
            context.renderContext
        ));
        releaseEmbeddedPreviewMinimumHeight(definitionRoot);
        return true;
    }

    const fullSourceText = await readFullSourceText(context.sourcePath, context.app);
    if (!isCurrent()) {
        return true;
    }
    if (!fullSourceText) {
        getCurrentDefinitionRoots(definitionRoot).forEach(root => normalizeExistingDefinitionLists(
            root,
            context.postProcessorContext,
            context.config,
            context.renderContext
        ));
        releaseEmbeddedPreviewMinimumHeight(definitionRoot);
        return true;
    }

    context.fullSource = fullSourceText;
    if (!hasDefinitionLists(fullSourceText, context.config)) {
        getCurrentDefinitionRoots(definitionRoot)
            .forEach(root => removeDefinitionLists(root, context.app));
        return false;
    }
    for (const root of getCurrentDefinitionRoots(definitionRoot)) {
        if (!isCurrent()) {
            break;
        }
        await normalizeExistingDefinitionListsWithHost(
            root,
            context,
            fullSourceText,
            isCurrent
        );
    }
    releaseEmbeddedPreviewMinimumHeight(definitionRoot, context.app);
    return true;
}

function getCurrentDefinitionRoots(root: HTMLElement): HTMLElement[] {
    if (root.classList.contains('markdown-embed')) {
        const embedSections = Array.from(root.querySelectorAll<HTMLElement>('.markdown-preview-section'));
        return embedSections.length > 0 ? embedSections : [root];
    }

    if (root.classList.contains('markdown-preview-section')) {
        return [root];
    }

    const currentSection = root.closest<HTMLElement>('.markdown-preview-section');
    if (currentSection) {
        return [currentSection];
    }

    const nestedSections = Array.from(root.querySelectorAll<HTMLElement>('.markdown-preview-section'));
    return nestedSections.length > 0 ? nestedSections : [root];
}

function queueDefinitionListReconciliation(callback: () => void): void {
    if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(callback);
        return;
    }

    window.setTimeout(callback, 0);
}

/** Remove the room for replaced sections if Obsidian cannot be asked to measure them again. */
function releaseEmbeddedPreviewMinimumHeight(root: HTMLElement, app?: unknown): void {
    const embed = root.classList.contains('markdown-embed') ?
        root :
        root.closest<HTMLElement>('.markdown-embed');
    if (!embed) {
        return;
    }

    const sections = Array.from(embed.querySelectorAll<HTMLElement>('.markdown-preview-section'))
        .filter(section => section.querySelector(DEFINITION_LIST_SELECTOR) &&
            !findPreviewRenderer(app as App | undefined, section));
    sections.forEach(section => {
        section.setCssProps({ [MIN_HEIGHT_CSS_PROPERTY]: '0px' });
    });
}

function createObserverRenderChild(
    containerEl: HTMLElement,
    onunload: () => void
): MarkdownRenderChild {
    return new DefinitionListObserverChild(containerEl, onunload);
}

class DefinitionListObserverChild extends MarkdownRenderChild {
    constructor(
        containerEl: HTMLElement,
        private readonly handleUnload: () => void
    ) {
        super(containerEl);
    }

    onunload(): void {
        this.handleUnload();
    }
}
