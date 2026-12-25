import { ExampleListPanelModule } from '../../../src/views/panels/modules/ExampleListPanelModule';
import { openPanel } from './panelHarness';

jest.mock('obsidian');

const flush = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 0));

describe('BasePanelModule', () => {
    beforeEach(() => {
        // Without it, all items count as long ones, which can be expanded.
        Object.defineProperty(global, 'ResizeObserver', { configurable: true, value: undefined });
    });

    afterEach(() => jest.restoreAllMocks());

    async function openExpanded() {
        const panel = openPanel(ExampleListPanelModule, '(@a) x');
        const getToggle = (): HTMLElement | null => panel.container.querySelector('.pem-panel-item-toggle');
        await flush();
        getToggle()?.click();
        const isExpanded = async (): Promise<boolean> => {
            await flush();
            return getToggle()?.getAttribute('aria-expanded') === 'true';
        };
        expect(await isExpanded()).toBe(true);
        return { ...panel, isExpanded };
    }

    it('keeps items expanded while the note is edited, and while another panel is shown', async () => {
        const { container, isExpanded, panel, update, view } = await openExpanded();
        update('(@a) y');
        expect(await isExpanded()).toBe(true);

        panel.onDeactivate();
        expect(container.childElementCount).toBe(0);
        panel.onActivate(container, view);
        expect(await isExpanded()).toBe(true);
    });

    it('does not expand items with another name, or in another note', async () => {
        const { isExpanded, update } = await openExpanded();
        update('(@b) x');
        expect(await isExpanded()).toBe(false);

        const other = await openExpanded();
        Object.assign(other.view, { file: { path: 'other.md' } });
        other.update('(@a) x');
        expect(await other.isExpanded()).toBe(false);
    });

    it('expands items with the same name one by one', async () => {
        const { getItems } = openPanel(ExampleListPanelModule, '(@a) x\n\nt\n\n(@a) y');
        await flush();
        getItems()[1].querySelector<HTMLElement>('.pem-panel-item-toggle')?.click();
        expect(getItems().map(item => item.querySelector('.is-expanded') !== null)).toEqual([false, true]);
    });

    it('says that there is no note', () => {
        const { container, panel } = openPanel(ExampleListPanelModule, '(@a) x');
        panel.onUpdate(null);
        expect(container.textContent).toBe('No active file');
        expect(container.querySelector('.pem-example-list-view-empty')).not.toBeNull();
    });
});
