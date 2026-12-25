import { Notice } from 'obsidian';

import type { PandocNoticePort } from '../../core';

const ERROR_DURATION_MS = 8000;

export const obsidianPandocNotices: PandocNoticePort = {
    showProgress: message => {
        const notice = new Notice(message, 0);
        return () => notice.hide();
    },
    showError: message => {
        new Notice(message, ERROR_DURATION_MS);
    },
    showSuccess: message => {
        new Notice(message);
    }
};
