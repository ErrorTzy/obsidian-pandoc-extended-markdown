import type { PandocNoticePort } from '../ports';
import type { PandocExportResult, PandocExportRun } from './types';

/** Runs an export, and tells the user about it, who can cancel it as long as it runs. */
export async function runExportWithNotices(
    notices: PandocNoticePort,
    run: PandocExportRun,
    cancellation = new AbortController()
): Promise<PandocExportResult> {
    const closeProgress = notices.showProgress('Exporting with Pandoc...', () => cancellation.abort());
    try {
        const result = await run(cancellation.signal);
        if (result.ok) notices.showSuccess(`Exported ${result.outputPath}`);
        if (result.problem) {
            notices.showProblem(result.problem, action => {
                void result.solve?.(action).then(nextRun => nextRun && runExportWithNotices(notices, nextRun));
            });
        } else if (!result.ok) {
            notices.showError(result.error ?? 'Pandoc export failed.');
        }
        return result;
    } finally {
        closeProgress();
    }
}
