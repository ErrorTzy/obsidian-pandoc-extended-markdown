import { describe, expect, it, jest } from '@jest/globals';

import { runExportWithNotices } from '../../../src/pandoc/core/export/exportNotices';
import type { PandocExportResult } from '../../../src/pandoc/core/export/types';
import type { PandocNoticePort } from '../../../src/pandoc/core/ports';
import type { PandocProblem } from '../../../src/pandoc/core/problems/types';

const PROBLEM: PandocProblem = { id: 'pandoc-missing', title: '', explanation: '', actions: ['check-again'] };

describe('messages about an export', () => {
    it('try again after a problem was solved', async () => {
        const notices = createNotices();
        const solved: PandocExportResult = { ok: true, outputPath: '/out/note.pdf' };
        const solve = jest.fn(async () => async () => solved);

        await runExportWithNotices(notices, async () => ({ ok: false, error: 'raw', problem: PROBLEM, solve }));
        expect(notices.showError).not.toHaveBeenCalled();
        expect(notices.showProblem).toHaveBeenCalledWith(PROBLEM, expect.any(Function));

        notices.showProblem.mock.calls[0][1]('check-again');
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(solve).toHaveBeenCalledWith('check-again');
        expect(notices.showSuccess).toHaveBeenCalledWith('Exported /out/note.pdf');
    });

    it('do nothing more if the problem stays', async () => {
        const notices = createNotices();
        await runExportWithNotices(notices, async () => ({ ok: false, problem: PROBLEM, solve: async () => undefined }));
        notices.showProblem.mock.calls[0][1]('locate-pandoc');
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(notices.showProgress).toHaveBeenCalledTimes(1);
    });

    it('also tell what a file lacks', async () => {
        const notices = createNotices();
        await runExportWithNotices(notices, async () => ({ ok: true, outputPath: '/a.pdf', problem: PROBLEM }));

        expect(notices.showSuccess).toHaveBeenCalledTimes(1);
        expect(notices.showProblem).toHaveBeenCalledTimes(1);
    });
});

function createNotices() {
    return {
        showProgress: jest.fn<PandocNoticePort['showProgress']>(() => () => undefined),
        showError: jest.fn<PandocNoticePort['showError']>(),
        showProblem: jest.fn<PandocNoticePort['showProblem']>(),
        showSuccess: jest.fn<PandocNoticePort['showSuccess']>()
    };
}
