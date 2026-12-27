import { expect, it } from '@jest/globals';

import { sortIndependentRows } from '../../../../src/pandoc/core/options/rowOrder';

it.each([
    ['another option', ['--toc', '-V a=1'], ['-V a=1', '--toc'], true],
    ['another variable', ['-V a=1', '-V b=1'], ['-V b=1', '-V a=1'], true],
    ['the same variable', ['-V a=1', '-V a=2'], ['-V a=2', '-V a=1'], false],
    ['the same option', ['--css a', '--css b'], ['--css b', '--css a'], false],
    ['a filter', ['-F a', '--citeproc'], ['--citeproc', '-F a'], false],
    ['a Lua filter, which runs before or after the citations', ['--citeproc', '-L a.lua'], ['-L a.lua', '--citeproc'], false],
    ['formulas', ['--mathml', '--mathjax'], ['--mathjax', '--mathml'], false],
    ['a file of defaults', ['--toc', '-d a'], ['-d a', '--toc'], false]
])('knows whether the order counts next to %s', (_name, a, b, isSame) => {
    const sort = (rows: string[]) => JSON.stringify(sortIndependentRows(rows.map(row => {
        const [key, value = ''] = row.split(' ');
        return { key, value };
    })));
    expect(sort(a) === sort(b)).toBe(isSame);
});
