/** Makes the place for a preview without pages, and returns the element which scrolls. */
export function createFlowPreview(container: HTMLElement, notice?: string): HTMLElement {
    const preview = container.createDiv({ cls: `pem-pandoc-flow-preview${notice ? ' has-notice' : ''}` });
    if (notice) {
        preview.createEl('div', {
            cls: 'pem-pandoc-flow-preview-notice',
            text: notice,
            attr: { 'aria-live': 'polite' }
        });
    }

    return preview.createDiv({ cls: 'pem-pandoc-flow-preview-viewport' });
}
