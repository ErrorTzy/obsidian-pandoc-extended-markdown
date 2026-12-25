/**
 * @jest-environment jsdom
 */

import { App, Component, MarkdownRenderer, setTooltip } from 'obsidian';

import { CustomLabelReferenceWidget } from '../../../src/live-preview/widgets/customLabelWidget';
import { ExampleReferenceWidget } from '../../../src/live-preview/widgets/referenceWidget';

jest.mock('obsidian', () => ({
    ...jest.requireActual('../../../__mocks__/obsidian'),
    setTooltip: jest.fn(),
    MarkdownRenderer: { render: jest.fn(() => Promise.resolve()) }
}));

describe('hover previews of references', () => {
    const app = {} as App;
    const component = {} as Component;
    const context = {
        getExampleNumber: () => 1,
        getCustomLabel: () => 'P1',
        getDivReference: () => undefined
    };

    const getRenderedText = (element: HTMLElement): string => {
        element.dispatchEvent(new MouseEvent('mouseenter'));
        return jest.mocked(MarkdownRenderer.render).mock.lastCall?.[1] ?? '';
    };

    beforeEach(() => jest.clearAllMocks());

    it('renders the Markdown of an example, with the references in it', () => {
        const widget = new ExampleReferenceWidget(2, '*reference* to (@a)', undefined, 0, app, component, context);
        expect(getRenderedText(widget.toDOM())).toBe('*reference* to (1)');
    });

    it('renders the Markdown of a custom label item, with the references in it', () => {
        const widget = new CustomLabelReferenceWidget(
            'P2', '*From* {::P(#a)}', undefined as never, 0, app, component, context);
        expect(getRenderedText(widget.toDOM())).toBe('*From* (P1)');
    });

    it('shows the source in a tooltip if nothing can be rendered', () => {
        const element = new ExampleReferenceWidget(1, '*text*').toDOM();
        expect(setTooltip).toHaveBeenCalledWith(element, '*text*', expect.anything());
    });
});
