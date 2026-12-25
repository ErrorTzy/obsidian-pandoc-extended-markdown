import type { PandocNoticePort } from '../ports';
import type { PandocExportResult } from './types';

/** Runs an export, and tells the user about it, who can cancel it as long as it runs. */
export async function runExportWithNotices(
    notices: PandocNoticePort,
    run: (signal: AbortSignal) => Promise<PandocExportResult>,
    cancellation = new AbortController()
): Promise<PandocExportResult> {
    const closeProgress = notices.showProgress('Exporting with Pandoc...', () => cancellation.abort());
    try {
        const result = await run(cancellation.signal);
        if (result.ok) {
            notices.showSuccess(`Exported ${result.outputPath}`);
        } else {
            notices.showError(result.error ?? 'Pandoc export failed.');
        }
        return result;
    } finally {
        closeProgress();
    }
}
