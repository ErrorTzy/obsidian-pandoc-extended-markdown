import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';

import { describe, expect, it } from '@jest/globals';

const JSZIP = 'node_modules/jszip/dist/jszip.min.js';
const REVEAL = 'reveal/reveal.js.txt';

/** Runs `applyPatches` of `build/patches.mjs` in Node, as the build does, and gives what it returns or throws. */
function applyPatches(path: string, source: string): { result: string; error?: string } {
    const script = `import { readFileSync } from 'node:fs';
        import { applyPatches } from './build/patches.mjs';
        let answer;
        try { answer = { result: applyPatches(${JSON.stringify(path)}, readFileSync(0, 'utf8')) }; }
        catch (error) { answer = { result: '', error: error.message }; }
        console.log(JSON.stringify(answer));`;
    return JSON.parse(execFileSync('node', ['--input-type=module', '-e', script], {
        encoding: 'utf8', input: source, maxBuffer: 2 ** 24
    })) as { result: string; error?: string };
}

describe('applyPatches', () => {
    it.each([JSZIP, REVEAL])('leaves nothing in %s which makes script elements or code from text', path => {
        const { result, error } = applyPatches(path, readFileSync(path, 'utf8'));

        expect(error).toBeUndefined();
        expect(result.length).toBeGreaterThan(50_000);
        expect(result).not.toMatch(/createElement\(\s*["'`]script|new Function|\beval\(/);
    });

    it.each([
        ['MutationObserver and postMessage', {}],
        ['timers only', { MutationObserver: undefined, WebKitMutationObserver: undefined, MessageChannel: undefined, postMessage: undefined }],
    ])('leaves a JSZip which writes and reads archives with %s', async (_, missing) => {
        const { result } = applyPatches(JSZIP, readFileSync(JSZIP, 'utf8'));
        // What the file finds in place of the globals of a page.
        const page: Record<string, unknown> = {
            document, setTimeout, addEventListener: window.addEventListener.bind(window),
            MutationObserver, postMessage: undefined, ...missing
        };
        const module = { exports: {} as { new(): Archive; loadAsync(data: Uint8Array): Promise<Archive> } };
        const run = compileFunction(result, ['module', 'exports', 'global', 'self', 'window']) as (...args: unknown[]) => void;
        run(module, module.exports, page, page, page);

        const archive = new module.exports();
        archive.file('a.txt', 'text');
        const data = await archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

        await expect((await module.exports.loadAsync(data)).file('a.txt').async('string')).resolves.toBe('text');
    });

    it('fails if a new version of a file has other code', () => {
        expect(applyPatches(JSZIP, 'var a=1;').error).toMatch(/jszip\.min\.js.*build\/patches\.mjs/s);
        expect(applyPatches(REVEAL, 'var a=1;').error).toMatch(/reveal\.js\.txt.*build\/patches\.mjs/s);
    });

    it('leaves other files as they are', () => {
        expect(applyPatches('reveal/notes.js.txt', 'var a=1;').result).toBe('var a=1;');
    });
});

interface Archive {
    file(name: string, text: string): void;
    file(name: string): { async(type: 'string'): Promise<string> };
    generateAsync(options: { type: 'uint8array'; compression: 'DEFLATE' }): Promise<Uint8Array>;
}
