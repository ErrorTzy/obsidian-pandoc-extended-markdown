import { problemActionLabel } from '../../../core';
import { createButton } from './controls';
import type { PandocProblem, PandocProblemAction } from '../../../core';

const COPIED_DURATION_MS = 2000;

/**
 * Adds what is wrong, and what the user can do about it. Pages and copies are handled here,
 * `onAction` gets all other actions.
 */
export function renderProblem(
    container: HTMLElement,
    problem: PandocProblem,
    onAction: (action: PandocProblemAction) => void
): HTMLElement {
    const { actions, details, explanation, hint, installCommand, links = [], title, url } = problem;
    const element = container.createDiv({ cls: 'pem-pandoc-problem', attr: { role: 'alert' } });
    element.createDiv({ cls: 'pem-pandoc-problem-title', text: title });
    element.createEl('p', { text: explanation });

    if (links.length > 0) {
        const list = element.createEl('ul', { cls: 'pem-pandoc-problem-links' });
        for (const link of links) {
            list.createEl('li').createEl('a', { text: link.text, attr: { href: link.url, target: '_blank' } });
        }
    }
    if (installCommand) {
        const row = element.createDiv({ cls: 'pem-pandoc-problem-command' });
        row.createEl('span', { text: 'Or in a terminal:' });
        row.createEl('code', { text: installCommand });
        createCopyButton(row, 'Copy', installCommand);
    }

    const buttons = element.createDiv({ cls: 'pem-pandoc-problem-actions' });
    actions.filter(action => action !== 'copy-details').forEach((action, index) => {
        const button = createButton(buttons, problemActionLabel(problem, action), () => {
            if (action === 'get-pandoc' || action === 'get-latex') window.open(url);
            else onAction(action);
        });
        // What the plugin has chosen is better for most notes than the way back.
        if (index === 0 && problem.id !== 'engine-chosen') button.classList.add('mod-cta');
    });
    if (details) createCopyButton(buttons, problemActionLabel(problem, 'copy-details'), details);

    if (hint) element.createEl('p', { cls: 'pem-pandoc-problem-hint', text: hint });
    if (details) {
        const section = element.createEl('details');
        section.createEl('summary', { text: 'Details' });
        section.createEl('pre', { text: details });
    }
    return element;
}

function createCopyButton(container: HTMLElement, label: string, text: string): void {
    const button = createButton(container, label, () => {
        void navigator.clipboard.writeText(text).then(() => {
            button.setText('Copied');
            window.setTimeout(() => button.setText(label), COPIED_DURATION_MS);
        });
    });
}
