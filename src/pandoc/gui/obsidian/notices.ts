import { Notice } from 'obsidian';

import type { PandocNoticePort } from '../../core';

const ERROR_DURATION_MS = 8000;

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
    showSuccess: message => {
        new Notice(message);
    }
};
