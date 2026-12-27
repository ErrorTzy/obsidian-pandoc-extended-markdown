import { Notice } from 'obsidian';

import { createButton } from './modals/controls';
import { renderProblem } from './modals/problemView';
import type { PandocNoticePort } from '../../core';

const ERROR_DURATION_MS = 8000;

/** What was thrown, as a sentence for the user. */
export function describeFailure(introduction: string, error: unknown): string {
    return `${introduction}: ${error instanceof Error ? error.message : String(error)}`;
}

/**
 * For work which nothing waits for. What it throws is shown, as it would end nowhere otherwise, and the
 * user would only see that nothing happens.
 */
export function showFailure(
    work: Promise<unknown>,
    introduction: string,
    showError: (message: string) => void = message => obsidianPandocNotices.showError(message)
): void {
    work.catch((error: unknown) => {
        console.error(error);
        showError(describeFailure(introduction, error));
    });
}

export const obsidianPandocNotices: PandocNoticePort = {
    showProgress: (message, onCancel) => {
        const content = document.createDocumentFragment();
        const button = document.createElement('button');
        button.textContent = 'Cancel';
        button.onclick = onCancel;
        content.append(`${message} `, button);
        const notice = new Notice(content, 0);
        return () => notice.hide();
    },
    showError: message => {
        new Notice(message, ERROR_DURATION_MS);
    },
    showProblem: (problem, onAction) => {
        const element = createDiv();
        const view = renderProblem(element, problem, action => {
            notice.hide();
            onAction(action);
        });
        // A click on a notice closes it, but this one has details to open and text to select.
        view.onclick = event => event.stopPropagation();
        createButton(view, 'Close', () => notice.hide());
        const content = document.createDocumentFragment();
        content.append(element);
        const notice = new Notice(content, 0);
    },
    showSuccess: message => {
        new Notice(message);
    }
};
