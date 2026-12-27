import type { PandocNoticePort } from '../ports';
import type { PandocProblemAction } from '../problems/types';
import type { PandocExportResult, PandocExportRun } from './types';

/**
 * Runs an export, and tells the user about it, who can cancel it as long as it runs.
 * It never rejects: an export which ends without a word looks as if nothing had happened.
 */
export async function runExportWithNotices(
    notices: PandocNoticePort,
    run: PandocExportRun,
    cancellation = new AbortController()
): Promise<PandocExportResult> {
    const closeProgress = notices.showProgress('Exporting with Pandoc…', () => cancellation.abort());
    try {
        const result = await run(cancellation.signal);
        if (result.ok) notices.showSuccess(`Exported ${result.outputPath}`);
        if (result.problem) {
            notices.showProblem(result.problem, action => void exportAgain(notices, result, action));
        } else if (!result.ok) {
            notices.showError(result.error ?? 'Pandoc export failed.');
        }
        return result;
    } catch (error) {
        return showExportFailure(notices, error);
    } finally {
        closeProgress();
    }
}

/** Exports again if the action has solved the problem. */
async function exportAgain(
    notices: PandocNoticePort,
    result: PandocExportResult,
    action: PandocProblemAction
): Promise<void> {
    try {
        const nextRun = await result.solve?.(action);
        if (nextRun) await runExportWithNotices(notices, nextRun);
    } catch (error) {
        showExportFailure(notices, error);
    }
}

/** For what an export throws, which is no answer of Pandoc. */
export function showExportFailure(notices: PandocNoticePort, error: unknown): PandocExportResult {
    const message = error instanceof Error ? error.message : String(error);
    notices.showError(`The export failed: ${message}`);
    return { ok: false, error: message };
}
