/**
 * @jest-environment node
 */
import { findTool, missingTools, runUnless } from './tools';

describe('tests which need a program', () => {
    function createRunner() {
        const run = Object.assign(jest.fn(), { skip: Object.assign(jest.fn(), { each: jest.fn(() => jest.fn()) }) });
        return run as typeof run & typeof it;
    }

    it('run as they are if nothing is missing', () => {
        const runner = createRunner();

        expect(runUnless(runner, [])).toBe(runner);
    });

    it('are skipped with the reason in their name', () => {
        const runner = createRunner();
        const report = jest.fn();
        const test = () => undefined;

        runUnless(runner, ['pandoc', 'xelatex'], report)('writes a file', test, 500);

        expect(runner).not.toHaveBeenCalled();
        expect(runner.skip).toHaveBeenCalledWith('writes a file [skipped: needs pandoc, xelatex]', test, 500);
    });

    it('are skipped for each row of a table', () => {
        const runner = createRunner();
        const test = () => undefined;

        runUnless(runner, ['pandoc'], jest.fn()).each([['a'], ['b']])('writes %s', test);

        expect(runner.skip.each).toHaveBeenCalledWith([['a'], ['b']]);
        expect(runner.skip.each.mock.results[0].value).toHaveBeenCalledWith('writes %s [skipped: needs pandoc]', test);
    });

    it('say once for a spec what is missing, as Jest only counts skipped tests', () => {
        const report = jest.fn();
        const skipping = runUnless(createRunner(), ['pandoc'], report);

        skipping('one', () => undefined);
        skipping.each([1, 2])('two %s', () => undefined);

        expect(report).toHaveBeenCalledTimes(1);
        expect(report).toHaveBeenCalledWith('needs pandoc');
    });

    it('find the programs which are installed', () => {
        expect(findTool('node')).toMatch(/node/);
        expect(missingTools(['node', 'no-such-program-of-the-tests'])).toEqual(['no-such-program-of-the-tests']);
    });
});
