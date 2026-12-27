import { Notice } from 'obsidian';

/** Shows a message with one button, which also closes it. Returns what takes the message away earlier. */
export function showActionNotice(
    message: string,
    buttonText: string,
    onClick: () => void,
    durationMs: number
): () => void {
    const content = document.createDocumentFragment();
    const button = document.createElement('button');
    button.textContent = buttonText;
    content.append(`${message} `, button);
    const notice = new Notice(content, durationMs);
    button.onclick = () => {
        notice.hide();
        onClick();
    };
    return () => notice.hide();
}
