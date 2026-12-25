export function createFlowPreview(
    container: HTMLElement,
    cls: string,
    noticeText?: string
): HTMLElement {
    const preview = container.createDiv({
        cls: `pem-pandoc-flow-preview ${cls}${noticeText ? ' has-notice' : ''}`
    });
    if (noticeText) {
        preview.createEl('div', {
            cls: 'pem-pandoc-flow-preview-notice',
            text: noticeText,
            attr: { 'aria-live': 'polite' }
        });
    }

    return preview.createDiv({ cls: 'pem-pandoc-flow-preview-viewport' });
}
