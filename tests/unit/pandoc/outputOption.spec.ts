import { describe, expect, it } from '@jest/globals';

import { splitOutputOption } from '../../../src/pandoc/core/args/outputOption';

describe('splitOutputOption', () => {
    it.each([
        [['input.md', '-o', 'real.pdf'], 'real.pdf', ['input.md']],
        [['input.md', '--output', 'real.pdf'], 'real.pdf', ['input.md']],
        [['input.md', '--output=real.pdf'], 'real.pdf', ['input.md']],
        [['input.md', '-oreal.pdf'], 'real.pdf', ['input.md']],
        [['-o', 'first.pdf', '--toc', '--output=last.pdf'], 'last.pdf', ['--toc']],
        [['input.md', '-t', 'html'], undefined, ['input.md', '-t', 'html']]
    ])('splits %j', (args, outputPath, otherArgs) => {
        expect(splitOutputOption(args)).toEqual({ outputPath, otherArgs });
    });
});
