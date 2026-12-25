import { Notice } from 'obsidian';

/** Run a function, and return a fallback if it throws an error. */
export function withErrorBoundary<T>(fn: () => T, fallback: T, action: string): T {
    try {
        return fn();
    } catch (error) {
        handleError(error, action);
        return fallback;
    }
}

/**
 * Show an error to the user, and log it with its stack.
 *
 * @param action What has failed, in words for the user, like 'Render table cell'.
 */
export function handleError(error: unknown, action: string): void {
    const failure = `Pandoc Extended Markdown: ${action} failed.`;
    console.error(failure, error);
    new Notice(`${failure} ${error instanceof Error ? error.message : String(error)}`);
}
