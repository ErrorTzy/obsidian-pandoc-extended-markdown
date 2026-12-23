import {
    App,
    Component,
    MarkdownPostProcessorContext,
    MarkdownRenderChild,
    MarkdownRenderer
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
    settings: Partial<PandocExtendedMarkdownSettings> = {};
    private sections: FakeSection[] = [];
    private renderChildren: MarkdownRenderChild[] = [];
    private text = '';

    constructor() {
        super();
        this.container.className = 'markdown-preview-sizer markdown-preview-section';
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

    private unloadRemovedChildren(): void {
        const isRemoved = ({ containerEl }: MarkdownRenderChild) =>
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
            sourcePath: 'note.md',
            frontmatter: null,
            containerEl: this.container,
            addChild: (child: MarkdownRenderChild) => {
                this.renderChildren.push(child);
                this.addChild(child);
            },
            getSectionInfo: (target: HTMLElement) => {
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
            createApp()
        );
    }
}

export function createApp(): App {
    return {
        metadataCache: { getFirstLinkpathDest: () => null },
        workspace: { getActiveFile: () => null },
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
