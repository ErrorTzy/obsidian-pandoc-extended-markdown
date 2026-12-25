import { FootnotePanelModule } from '../../../src/views/panels/modules/FootnotePanelModule';
import { App, Component, MarkdownView, Plugin } from 'obsidian';

jest.mock('obsidian', () => ({
    ...jest.requireActual('../../__mocks__/obsidian'),
    MarkdownRenderer: {
        render: jest.fn()
    }
}));

const renderContentWithMathMock = jest.fn((element: HTMLElement, content: string) => {
    let rendered = content;
    rendered = rendered.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    rendered = rendered.replace(/\*(.*?)\*/g, '<em>$1</em>');
    element.innerHTML = rendered;
});

jest.mock('../../../src/views/panels/utils/viewInteractions', () => ({
    renderContentWithMath: (...args: any[]) => renderContentWithMathMock(...args)
}));

class MockPlugin extends Plugin {
    settings = { enableCustomLabelLists: true };
    registerHoverLinkSource() {}
}

describe('FootnotePanelModule', () => {
    let app: App;
    let plugin: MockPlugin;
    let module: FootnotePanelModule;
    let mockMarkdownView: MarkdownView;
    let containerEl: HTMLElement & { empty?: () => void; createEl?: any };
    let editorSetCursor: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        document.body.innerHTML = '';

        containerEl = document.createElement('div') as typeof containerEl;
        containerEl.empty = function() {
            while (this.firstChild) {
                this.removeChild(this.firstChild);
            }
        };
        const createElFunc = function(this: any, tag: string, options?: any) {
            const el = document.createElement(tag) as typeof containerEl;
            if (options?.text) el.textContent = options.text;
            if (options?.cls) el.className = options.cls;
            el.createEl = createElFunc;
            el.empty = containerEl.empty;
            this.appendChild(el);
            return el;
        };
        containerEl.createEl = createElFunc;
        document.body.appendChild(containerEl);

        app = new App();
        plugin = new MockPlugin(app, {} as any);

        mockMarkdownView = new MarkdownView();
        mockMarkdownView.file = { path: 'test.md' } as any;
        editorSetCursor = jest.fn();

        mockMarkdownView.editor = {
            getValue: jest.fn().mockReturnValue(`Footnote reference[^1].\n\n[^1]: Footnote *content* with math $E=mc^2$.`),
            setCursor: editorSetCursor,
            scrollIntoView: jest.fn(),
            cursorCoords: jest.fn().mockReturnValue({ top: 100, left: 10 })
        } as any;

        module = new FootnotePanelModule(plugin as any);
    });

    it('renders footnote content through renderContentWithMath', () => {
        module.onActivate(containerEl, mockMarkdownView);

        expect(renderContentWithMathMock).toHaveBeenCalledWith(
            expect.any(HTMLElement),
            'Footnote *content* with math $E=mc^2$.',
            app,
            expect.any(Component),
            expect.any(Object)
        );

        const contentEl = containerEl.querySelector(`.${'pem-footnote-panel-content'}`);
        expect(contentEl).not.toBeNull();
        expect(contentEl?.innerHTML).toContain('<em>content</em>');
        expect(contentEl?.textContent).toContain('E=mc^2');
    });

    it('keeps a long footnote label and its definition in separate panel regions', () => {
        const label = 'small-details-with-a-much-longer-unbroken-title';
        (mockMarkdownView.editor.getValue as jest.Mock).mockReturnValue(
            `A reference[^${label}].\n\n[^${label}]: Small details can make a page easier to return to.`
        );

        module.onActivate(containerEl, mockMarkdownView);

        const row = containerEl.querySelector('.pem-footnote-panel-row');
        const identity = row?.querySelector('.pem-panel-item-identity');
        const definition = row?.querySelector('.pem-footnote-panel-content');
        expect(identity?.textContent).toBe(`[^${label}]`);
        expect(definition?.textContent).toBe('Small details can make a page easier to return to.');
        expect(identity?.nextElementSibling?.contains(definition ?? null)).toBe(true);
    });

    it('highlights the line which it goes to', () => {
        jest.useFakeTimers();
        const line = document.createElement('div');
        line.className = 'cm-line cm-active';
        const dom = document.createElement('div');
        dom.appendChild(line);
        Object.assign(mockMarkdownView.editor, { cm: { dom } });
        module.onActivate(containerEl, mockMarkdownView);

        containerEl.querySelector<HTMLElement>('.pem-footnote-panel-content')?.click();
        jest.advanceTimersByTime(100);
        expect(line.classList.contains('custom-label-highlight')).toBe(true);

        jest.advanceTimersByTime(2000);
        expect(line.classList.contains('custom-label-highlight')).toBe(false);
        jest.useRealTimers();
    });

    it('moves cursor after the footnote marker when clicking the index', () => {
        module.onActivate(containerEl, mockMarkdownView);

        const marker = '[^1]';
        const referenceLine = 'Footnote reference[^1].';
        const expectedCh = referenceLine.indexOf(marker) + marker.length;

        const indexCell = containerEl.querySelector(`.${'pem-footnote-panel-index'}`);
        expect(indexCell).not.toBeNull();

        indexCell?.dispatchEvent(new MouseEvent('click'));

        expect(editorSetCursor).toHaveBeenLastCalledWith({ line: 0, ch: expectedCh });
    });
});
