import { describe, expect, it, jest } from '@jest/globals';
import * as obsidian from 'obsidian';

import { obsidianPandocNotices } from '../../../src/pandoc/gui/obsidian/notices';

describe('messages during an export', () => {
    it('shows a button to cancel as long as the export runs', () => {
        const hide = jest.fn();
        const Notice = jest.spyOn(obsidian, 'Notice').mockImplementation(() => ({ hide }) as never);
        const onCancel = jest.fn();

        const close = obsidianPandocNotices.showProgress('Exporting...', onCancel);
        const [content, duration] = Notice.mock.calls[0] as [DocumentFragment, number];
        content.querySelector('button')!.click();

        expect(content.textContent).toBe('Exporting... Cancel');
        expect(duration).toBe(0);
        expect(onCancel).toHaveBeenCalledTimes(1);
        close();
        expect(hide).toHaveBeenCalledTimes(1);
        Notice.mockRestore();
    });
});
