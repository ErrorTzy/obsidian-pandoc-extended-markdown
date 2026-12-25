import { FootnotePanelModule } from '../../../src/views/panels/modules/FootnotePanelModule';
import { openPanel } from './panelHarness';

jest.mock('obsidian');

const NOTE = 'Footnote reference[^1].\n\n[^1]: Footnote *content* with math $E=mc^2$.';

describe('FootnotePanelModule', () => {
    afterEach(() => jest.restoreAllMocks());

    it('renders the Markdown of footnotes', () => {
        expect(openPanel(FootnotePanelModule, NOTE).takeRendered())
            .toEqual(['Footnote *content* with math $E=mc^2$.']);
    });

    it('shows the footnotes which the note shows', () => {
        const note = '`[^1]` or [^1]\n\n[^1]: First\nline\n\n```\n[^2]: code\n```';
        const { click, setCursor, takeRendered } = openPanel(FootnotePanelModule, note);
        expect(takeRendered()).toEqual(['First\nline']);

        click('.pem-footnote-panel-index');
        expect(setCursor).toHaveBeenLastCalledWith({ line: 0, ch: '`[^1]` or [^1]'.length });
    });

    it('keeps a long footnote label and its definition in separate panel regions', () => {
        const label = 'small-details-with-a-much-longer-unbroken-title';
        const { container } = openPanel(FootnotePanelModule,
            `A reference[^${label}].\n\n[^${label}]: Small details can make a page easier to return to.`);

        const row = container.querySelector('.pem-footnote-panel-row');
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
        const { click, editor } = openPanel(FootnotePanelModule, NOTE);
        Object.assign(editor, { cm: { dom } });

        click('.pem-footnote-panel-content');
        jest.advanceTimersByTime(100);
        expect(line.classList.contains('custom-label-highlight')).toBe(true);

        jest.advanceTimersByTime(2000);
        expect(line.classList.contains('custom-label-highlight')).toBe(false);
        jest.useRealTimers();
    });

    it('moves the cursor behind the reference when its index is clicked', () => {
        const { click, setCursor } = openPanel(FootnotePanelModule, NOTE);
        click('.pem-footnote-panel-index');
        expect(setCursor).toHaveBeenLastCalledWith({ line: 0, ch: 'Footnote reference[^1]'.length });
    });
});
