import { execFileSync } from 'node:child_process';

import { describe, expect, it } from '@jest/globals';

/** Runs a function of `build/bundleChecks.mjs` in Node, as the build does, and gives what it returns or throws. */
function call(name: 'checkInputs' | 'escapeRegExps', argument: unknown): { result?: string; error?: string } {
    const script = `import * as checks from './build/bundleChecks.mjs';
        let answer;
        try { answer = { result: checks.${name}(${JSON.stringify(argument)}) }; } catch (error) { answer = { error: error.message }; }
        console.log(JSON.stringify(answer));`;
    return JSON.parse(execFileSync('node', ['--input-type=module', '-e', script], { encoding: 'utf8' })) as { result?: string };
}

function metafile(...paths: string[]): unknown {
    return { inputs: Object.fromEntries(paths.map(path => [path, { bytes: 1 }])) };
}

describe('escapeRegExps', () => {
    it('writes the characters of regular expressions which are not ASCII as escapes', () => {
        const { result } = call('escapeRegExps', 'var a=/[,\uff0c\u3002]\u00b1/g,b=1/2,c=/\\p{L}\ud83d\ude00/u.test(d);');

        expect(result).toBe('var a=/[,\\uff0c\\u3002]\\u00b1/g,b=1/2,c=/\\p{L}\\ud83d\\ude00/u.test(d);');
        expect(new RegExp('[,\\uff0c\\u3002]').test('\u3002')).toBe(true);
    });

    it('leaves a bundle without such characters as it is', () => {
        const code = 'var a="\\u4e2d",b=/[a-z]+/i;/* caf\u00e9 */';

        expect(call('escapeRegExps', code).result).toBe(code);
    });

    it('fails for a character outside of Latin-1 which is not in a regular expression', () => {
        expect(call('escapeRegExps', 'var a=1;/* \u4e2d */var b=String.raw`\u3002`;').error)
            .toMatch(/U\+4E2D.*two bytes/s);
    });

    it('fails for a character which a regular expression escapes with a backslash', () => {
        expect(call('escapeRegExps', 'var a=/\\\uff0c/;').error).toMatch(/U\+FF0C.*backslash/s);
    });
});

describe('checkInputs', () => {
    it('accepts each package once, also from the folder of another checkout', () => {
        expect(call('checkInputs', metafile('src/core/main.ts', '../../node_modules/jszip/dist/jszip.min.js',
            '../../node_modules/@scope/name/index.js', '../../node_modules/@scope/other/index.js')).error).toBeUndefined();
    });

    it('fails if the bundle has a package twice', () => {
        expect(call('checkInputs', metafile('node_modules/jszip/dist/jszip.min.js', 'node_modules/jszip/lib/index.js')).error)
            .toMatch(/jszip.*twice/s);
        expect(call('checkInputs', metafile('node_modules/jszip/lib/index.js', 'node_modules/a/node_modules/jszip/lib/index.js'))
            .error).toMatch(/jszip.*twice/s);
    });
});
