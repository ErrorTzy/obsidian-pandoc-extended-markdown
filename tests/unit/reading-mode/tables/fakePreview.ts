import {
    App,
    Component,
    MarkdownPostProcessorContext,
    MarkdownRenderChild,
    MarkdownRenderer,
    TFile
} from 'obsidian';

import { processReadingMode } from '../../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import {
    PandocExtendedMarkdownSettings,
    normalizeSettings
} from '../../../../src/shared/types/settingsTypes';

interface FakeSection {
    html: string;
    lineStart: number;
    lineEnd: number;
    element: HTMLElement;
}

/** Text and line ranges of the elements which Obsidian would make of a document. */
export type SectionInput = [html: string, lineStart: number, lineEnd?: number];

/** Renders sections like Obsidian, which keeps the elements of those with the same HTML. */
export class FakePreview extends Component {
    readonly container = document.createElement('div');
    readonly file = { path: 'note.md' } as TFile;
    sourcePath = this.file.path;
    readonly app: App;
    /** How often Obsidian had to go through its sections to find one. */
    searches = 0;
    /** Sections which Obsidian was asked to measure again. */
    readonly outdatedSections = new Set<HTMLElement>();
    renderRequests = 0;
    settings: Partial<PandocExtendedMarkdownSettings> = {};
    private sections: FakeSection[] = [];
    private renderChildren: MarkdownRenderChild[] = [];
    private text = '';

    constructor(
        /** Whether the renderer has the properties which are not part of the public API. */
        private readonly exposesSections = true,
        /** Whether another note shows this one, so that it has no view of its own. */
        isEmbedded = false,
        /** Whether a card of a canvas shows the note. */
        isInCanvas = false
    ) {
        super();
        this.container.className = 'markdown-preview-sizer markdown-preview-section';
        const containerEl = document.createElement('div');
        containerEl.className = 'markdown-preview-view';
        containerEl.append(this.container);
        const renderer = this.createRenderer();
        const view = isEmbedded
            ? { containerEl, file: { path: 'host.md' }, _children: [{ _children: [{ renderer }] }] }
            : { file: this.file, previewMode: { containerEl, renderer } };
        if (isEmbedded) {
            containerEl.classList.add('internal-embed', 'markdown-embed');
        }
        const card = { child: { previewMode: { containerEl, renderer } } };
        this.app = isInCanvas
            ? createApp([], [{ view: { containerEl, canvas: { nodes: new Map([['card', card]]) } } }])
            : createApp([{ view }]);
        this.load();
    }

    render(text: string, inputs: SectionInput[]): void {
        const available = [...this.sections];
        const added: FakeSection[] = [];
        this.text = text;
        this.sections = inputs.map(([html, lineStart, lineEnd = lineStart]) => {
            const index = available.findIndex(section => section.html === html);
            const section = index < 0
                ? { html, lineStart, lineEnd, element: document.createElement('div') }
                : available.splice(index, 1)[0];
            Object.assign(section, { lineStart, lineEnd });
            if (index < 0) {
                added.push(section);
            }
            return section;
        });
        added.forEach(section => this.renderSection(section));
        this.container.replaceChildren(...this.sections.map(({ element }) => element));
        this.unloadRemovedChildren();
    }

    /** Render all sections again into the same elements. */
    rerender(): void {
        this.sections.forEach(section => this.renderSection(section));
    }

    get html(): string {
        return this.sections.map(({ element }) => element.innerHTML).join('|');
    }

    get classes(): string[] {
        return this.sections.map(({ element }) => element.className);
    }

    private createRenderer(): object {
        const onRendered = (callback: () => void): void => callback();
        if (!this.exposesSections) {
            return { onRendered };
        }
        const getText = (): string => this.text;
        const getSections = (): object[] => this.sections.map(({ element, lineStart, lineEnd }) =>
            ({
                el: element,
                start: { line: lineStart },
                end: { line: lineEnd },
                resetCompute: () => this.outdatedSections.add(element)
            }));
        return {
            onRendered,
            queueRender: () => this.renderRequests++,
            sizerEl: this.container,
            get lastText() {
                return getText();
            },
            get sections() {
                return getSections();
            }
        };
    }

    private unloadRemovedChildren(): void {
        const isRemoved = ({ containerEl }: MarkdownRenderChild) =>
            containerEl !== this.container &&
            !this.sections.some(({ element }) => element.contains(containerEl));
        const removed = this.renderChildren.filter(isRemoved);
        this.renderChildren = this.renderChildren.filter(child => !isRemoved(child));
        removed.forEach(child => this.removeChild(child));
    }

    private renderSection({ element, html }: FakeSection): void {
        element.replaceChildren(...parseHtml(html));
        element.classList.add(`el-${element.firstElementChild?.tagName.toLowerCase() ?? 'div'}`);
        const context = {
            docId: 'document',
            sourcePath: this.sourcePath,
            frontmatter: null,
            containerEl: this.container,
            addChild: (child: MarkdownRenderChild) => {
                this.renderChildren.push(child);
                this.addChild(child);
            },
            getSectionInfo: (target: HTMLElement) => {
                this.searches++;
                const section = this.sections.find(candidate => candidate.element.contains(target));
                return section
                    ? { text: this.text, lineStart: section.lineStart, lineEnd: section.lineEnd }
                    : null;
            }
        } as unknown as MarkdownPostProcessorContext;
        void processReadingMode(
            element,
            context,
            createProcessorConfig({}, normalizeSettings(this.settings)),
            this.app
        );
    }
}

export function createApp(leaves: object[] = [], canvasLeaves: object[] = []): App {
    const leavesByType: Record<string, object[]> = { markdown: leaves, canvas: canvasLeaves };
    return {
        metadataCache: { getFirstLinkpathDest: () => null },
        workspace: { getActiveFile: () => null, getLeavesOfType: (type: string) => leavesByType[type] ?? [] },
        vault: { getAbstractFileByPath: () => null }
    } as unknown as App;
}

/** Render raw HTML as it is, and everything else as one paragraph. */
export function mockHtmlRendering(): void {
    (MarkdownRenderer.render as jest.Mock).mockImplementation(
        (_app: App, markdown: string, target: HTMLElement) => {
            target.append(...parseHtml(markdown.startsWith('<') && !markdown.startsWith('<span></span>')
                ? markdown
                : `<p>${markdown}</p>`));
            return Promise.resolve();
        }
    );
}

export function parseHtml(html: string): Node[] {
    return Array.from(new DOMParser().parseFromString(html, 'text/html').body.childNodes)
        .map(node => document.importNode(node, true));
}

/** Let updates which wait for the rest of a pass take place. */
export function settle(): Promise<void> {
    return new Promise(resolve => window.setTimeout(resolve, 0));
}
