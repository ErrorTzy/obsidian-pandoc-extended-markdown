import { describe, expect, it, jest } from '@jest/globals';

import { renderProblem } from '../../../src/pandoc/gui/obsidian/modals/problemView';
import type { PandocProblem } from '../../../src/pandoc/core/problems/types';
import { createContainer, recordNotices } from './guiFixture';
import { moveToPopout } from './popoutFixture';

const PROBLEM: PandocProblem = {
    id: 'pandoc-missing',
    title: 'Pandoc is needed.',
    explanation: 'It is free.',
    actions: ['get-pandoc', 'check-again', 'copy-details'],
    url: 'https://pandoc.org/installing.html',
    installCommand: 'brew install pandoc',
    links: [{ text: 'Font', url: 'https://example.org/' }],
    details: 'line 1\nline 2'
};

describe('view of a problem', () => {
    it('has a button for each action, and copies on its own', async () => {
        const writeText = jest.fn(async (_text: string) => undefined);
        Object.assign(navigator, { clipboard: { writeText } });
        const open = jest.spyOn(window, 'open').mockReturnValue(null);
        const { container, onAction } = render(PROBLEM);

        for (const button of container.querySelectorAll('button')) button.click();

        expect(open).toHaveBeenCalledWith(PROBLEM.url);
        expect(onAction.mock.calls).toEqual([['check-again']]);
        expect(writeText.mock.calls).toEqual([['brew install pandoc'], ['line 1\nline 2']]);
        open.mockRestore();
    });

    it('copies with the clipboard of its own window, as that of another window refuses', async () => {
        const writeText = jest.fn(async (_text: string) => undefined);
        const refuse = jest.fn(async () => Promise.reject(new Error('Document is not focused.')));
        Object.assign(navigator, { clipboard: { writeText: refuse } });
        const { container } = render(PROBLEM);
        Object.assign(moveToPopout(container).defaultView!.navigator, { clipboard: { writeText } });
        const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === 'Copy')!;

        button.click();
        await new Promise(resolve => setTimeout(resolve));

        expect(writeText.mock.calls).toEqual([['brew install pandoc']]);
        expect(refuse).not.toHaveBeenCalled();
        expect(button.textContent).toBe('Copied');
    });

    it('says so if the text cannot be copied', async () => {
        const notices = recordNotices();
        Object.assign(navigator, { clipboard: { writeText: async () => Promise.reject(new Error('Not allowed')) } });
        const { container } = render(PROBLEM);
        const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === 'Copy')!;

        button.click();
        await new Promise(resolve => setTimeout(resolve));

        expect(notices).toEqual(['The text could not be copied.']);
        expect(button.textContent).toBe('Copy');
    });

    it('keeps the line breaks of the details, which are folded', () => {
        const { container } = render(PROBLEM);

        expect(container.querySelector('details')!.open).toBe(false);
        expect(container.querySelector('details pre')!.textContent).toBe('line 1\nline 2');
        expect(container.querySelector('a')!.href).toBe('https://example.org/');
    });

    it('has no empty parts', () => {
        const { container } = render({ id: 'unknown', title: 'Failed', explanation: 'Why', actions: ['check-again'] });

        expect(container.textContent).toBe('FailedWhyTry again');
        expect(container.querySelector('details')).toBeNull();
    });
});

function render(problem: PandocProblem) {
    const container = createContainer();
    const onAction = jest.fn();
    renderProblem(container, problem, onAction);
    return { container, onAction };
}
