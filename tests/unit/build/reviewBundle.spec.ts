import { execFileSync } from 'node:child_process';

import { describe, expect, it } from '@jest/globals';

interface Lists {
    allowed?: Array<{ rule: string; near: string; times?: number; why: string }>;
    hosts?: Record<string, string>;
    texts?: string[];
}

/** Reviews `code` in Node with these lists in place of those of `build/reviewBundle.mjs`, and gives the problems. */
function review(code: string, { allowed = [], hosts = {}, texts = [] }: Lists = {}): string[] {
    const script = `import { reviewBundle } from './build/reviewBundle.mjs';
        const { allowed, hosts, texts, code } = ${JSON.stringify({ allowed, hosts, texts, code })};
        const lists = { allowed: allowed.map(entry => ({ ...entry, near: new RegExp(entry.near) })), hosts, texts: new Set(texts) };
        console.log(JSON.stringify(reviewBundle(code, lists)));`;
    return JSON.parse(execFileSync('node', ['--input-type=module', '-e', script], { encoding: 'utf8' })) as string[];
}

describe('reviewBundle', () => {
    it('accepts code which does nothing that the review forbids', () => {
        expect(review('var a=document.createElement("div");a.innerHTML="";a.textContent="eval";')).toEqual([]);
    });

    it.each([
        ['eval', 'var a=eval("1");'],
        ['eval', 'var a=(0,eval)("1");'],
        ['new Function', 'var a=new Function("return 1");'],
        ['lookbehind', 'var a=/(?<!a)b/;'],
        ['lookbehind', 'var a=new RegExp("(?<=a)b");'],
        ['script element', 'document.head.appendChild(document.createElement("script"));'],
        ['style element', 'var a=document.createElement(`style`);'],
        ['style element', 'var a=b.createElementNS(c,"style");'],
        ['HTML from text', 'a.innerHTML=b;'],
        ['HTML from text', 'a.insertAdjacentHTML("beforeend",b);'],
        ['network', 'async function a(){return await fetch(b)}'],
        ['network', 'var a=new XMLHttpRequest;'],
        ['code from elsewhere', 'WebAssembly.instantiate(a);'],
        ['dialog', 'window.alert("a");'],
        ['dialog', 'if(confirm("a"))b();'],
    ])('finds %s in %s', (rule, code) => {
        const problems = review(code);

        expect(problems).toHaveLength(1);
        expect(problems[0]).toContain(`${rule}:`);
    });

    it('accepts what the list allows, as often as it says', () => {
        const allowed = [{ rule: 'new Function', near: 'setImmediate=function', times: 1, why: 'Never with a string.' }];
        const code = 'a.setImmediate=function(b){new Function(""+b)};';

        expect(review(code, { allowed })).toEqual([]);
        expect(review(`${code}${'c='.repeat(100)}new Function(d);`, { allowed })[0]).toContain('new Function(d)');
        expect(review(code + code, { allowed })[0]).toMatch(/new Function: 2 places.*allows 1/s);
    });

    it('fails for an entry of the list which nothing needs any more', () => {
        const allowed = [{ rule: 'eval', near: 'webOdfSource', why: 'In the frame of WebODF.' }];

        expect(review('var a=1;', { allowed })[0]).toMatch(/eval.*webOdfSource.*not needed/s);
        expect(review('var a=1;', { hosts: { 'example.com': 'A link.' } })[0]).toMatch(/example\.com.*not needed/s);
    });

    it('finds addresses on the internet which the list does not have', () => {
        const hosts = { 'example.com': 'A link which the settings show.' };

        expect(review('var a="https://example.com/a",b="http://example.com";', { hosts })).toEqual([]);
        expect(review('var a="https://example.com/a",b="https://cdn.example.net/b.js";', { hosts })[0])
            .toContain('cdn.example.net');
    });

    it('reviews the text of files which the bundle has as text only for code which the plugin could run', () => {
        const text = 'a.innerHTML = `${b}`;\nb = fetch(c);';
        const code = `var a=${JSON.stringify(text)},b=\`${text.replace(/[`$\\]/g, '\\$&')}\`;`;

        expect(review(code, { texts: [text] })).toEqual([]);
        expect(review(code).map(problem => problem.split(':')[0]))
            .toEqual(['HTML from text', 'HTML from text', 'network', 'network']);
    });

    // The review of Obsidian does not know that such a text is a file for a browser, and rejected 1.8.10.
    it.each([
        ['script element', 'var a = document.createElement(`script`);'],
        ['script element', 'var a = document.createElement("script");'],
        ['eval', 'var a = eval(b);'],
        ['new Function', 'var a = new Function(b);'],
    ])('finds %s also in the text of a file', (rule, text) => {
        const problems = review(`var a=${JSON.stringify(text)};`, { texts: [text] });

        expect(problems).toHaveLength(1);
        expect(problems[0]).toContain(`${rule}:`);
    });
});
