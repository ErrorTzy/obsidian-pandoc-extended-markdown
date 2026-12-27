import { execFileSync } from 'node:child_process';

import { describe, expect, it } from '@jest/globals';

/** Makes the notices for a bundle of these files in Node, as the build does. */
function makeNotices(...paths: string[]): { result?: string; error?: string } {
    const metafile = { inputs: Object.fromEntries(paths.map(path => [path, { bytes: 1 }])) };
    const script = `import { makeNotices } from './build/thirdPartyNotices.mjs';
        let answer;
        try { answer = { result: makeNotices(${JSON.stringify(metafile)}) }; } catch (error) { answer = { error: error.message }; }
        console.log(JSON.stringify(answer));`;
    return JSON.parse(execFileSync('node', ['--input-type=module', '-e', script], { encoding: 'utf8' })) as { result?: string };
}

describe('makeNotices', () => {
    it('names the packages of the bundle with their version, license and holder of the copyright', () => {
        const { result } = makeNotices('src/core/main.ts', '../../node_modules/fflate/esm/browser.js');

        expect(result).toMatch(/\| fflate \| \d+\.\d+\.\d+ \| MIT \|/);
        expect(result).toMatch(/- Copyright \(c\) \d{4} Arjun Barrett/);
        expect(result).toContain('Permission is hereby granted, free of charge');
        expect(result).not.toContain('reveal.js');
    });

    it('names the packages which a package has inside its file', () => {
        const { result } = makeNotices('node_modules/jszip/dist/jszip.min.js');

        expect(result).toMatch(/\| jszip \| [\d.]+ \| \(MIT OR GPL-3\.0-or-later\), used under MIT \|/);
        expect(result).toMatch(/## pako\n\n- Version: [\d.]+\n- License: [^\n]+\n- Copyright[^\n]+\n- Source: [^\n]+\n- In `main\.js`: inside the file of jszip/);
        expect(result).toContain('| immediate |');
        expect(result).not.toContain('readable-stream');
    });

    it('names the works which come from no package', () => {
        const { result } = makeNotices('reveal/reveal.js.txt', 'reveal/fonts/league-gothic.css', 'csl/apa.csl',
            'src/pandoc/metadata/pandoc-options.man.txt');

        expect(result).toMatch(/\| reveal\.js \| \d+\.\d+\.\d+ \| MIT \|/);
        expect(result).toContain('| fitty |');
        expect(result).toContain('with Reserved Font Name: "League Gothic"');
        expect(result).toMatch(/- `csl\/apa\.csl`: APA Style 7th edition, updated \d{4}-\d\d-\d\d, by Brenton M\. Wiernik/);
        expect(result).toMatch(/\| Pandoc User.s Guide, section .Options. \| [\d.]+ \| GPL-2\.0-or-later \|/);
        expect(result).toContain('GNU GENERAL PUBLIC LICENSE');
    });

    it('fails for a file which is neither of the plugin nor of a known work', () => {
        expect(makeNotices('src/core/main.ts', 'vendor/library.js').error).toMatch(/vendor\/library\.js.*WORKS/s);
    });

    it('fails for a package which asks for a package that is not in the bundle', () => {
        expect(makeNotices('node_modules/docx-preview/dist/docx-preview.mjs').error).toMatch(/docx-preview asks for jszip/);
    });
});
