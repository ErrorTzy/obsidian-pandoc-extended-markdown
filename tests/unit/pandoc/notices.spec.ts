import { describe, expect, it, jest } from '@jest/globals';
import * as obsidian from 'obsidian';

import { obsidianPandocNotices } from '../../../src/pandoc/gui/obsidian/notices';
import { createContainer } from './guiFixture';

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

    it('shows a problem with its actions until one is chosen', () => {
        const hide = jest.fn();
        const Notice = jest.spyOn(obsidian, 'Notice').mockImplementation(() => ({ hide }) as never);
        Object.assign(globalThis, { createDiv: createContainer });
        const onAction = jest.fn();

        obsidianPandocNotices.showProblem({
            id: 'font-not-found', title: 'No font', explanation: '', actions: ['choose-font'], details: 'log'
        }, onAction);
        const [content, duration] = Notice.mock.calls[0] as [DocumentFragment, number];
        const onClick = jest.fn();
        const notice = document.createElement('div');
        notice.onclick = onClick;
        notice.append(content);
        notice.querySelector('summary')!.click();
        expect(duration).toBe(0);
        // Obsidian closes a notice by a click.
        expect(onClick).not.toHaveBeenCalled();

        notice.querySelector('button')!.click();
        expect(onAction).toHaveBeenCalledWith('choose-font');
        expect(hide).toHaveBeenCalledTimes(1);
        Notice.mockRestore();
    });
});
