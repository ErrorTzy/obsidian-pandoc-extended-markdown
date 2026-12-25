import { withErrorBoundary } from '../../../src/shared/utils/errorHandler';

describe('withErrorBoundary', () => {
    afterEach(() => jest.restoreAllMocks());

    it('returns the fallback after an error, which the console shows with its stack', () => {
        const log = jest.spyOn(console, 'error').mockImplementation();
        const error = new Error('no');
        expect(withErrorBoundary(() => { throw error; }, 'fallback', 'Render table')).toBe('fallback');
        expect(log).toHaveBeenCalledWith('Pandoc Extended Markdown: Render table failed.', error);
    });

    it('returns the result if there is no error', () => {
        const log = jest.spyOn(console, 'error').mockImplementation();
        expect(withErrorBoundary(() => 1, 0, 'Render table')).toBe(1);
        expect(log).not.toHaveBeenCalled();
    });
});
