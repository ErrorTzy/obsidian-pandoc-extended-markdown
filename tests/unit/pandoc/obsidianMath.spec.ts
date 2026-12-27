import { MessageChannel as NodeMessageChannel } from 'node:worker_threads';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as obsidian from 'obsidian';

import { drawMathLikeObsidian } from '../../../src/pandoc/gui/obsidian/workspace/obsidianMath';

const FORMULA = '<span class="math inline">$x$</span>';
const PAGE = `<head></head><p>${FORMULA}</p>`;

describe('formulas which are drawn like in Obsidian', () => {
    const fetchFont = jest.fn(async (_url: string) => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(3) }));
    let fontUrl: string;
    let mathJax: { tex2chtml: jest.Mock; chtmlStylesheet: () => HTMLElement; texReset: jest.Mock };

    beforeEach(() => {
        fontUrl = `${window.location.origin}/lib/mathjax/main.woff`;
        mathJax = {
            tex2chtml: jest.fn((tex: unknown) => {
                const element = document.createElement('mjx-container');
                element.textContent = String(tex);
                return element;
            }),
            chtmlStylesheet: () => {
                const style = document.createElement('style');
                style.textContent = `mjx-container { color: red; }\n@font-face {\n font-family: MJXTEX;\n src: url("${fontUrl}");\n}`;
                return style;
            },
            texReset: jest.fn()
        };
        // jsdom has neither.
        Object.assign(window, { MathJax: mathJax, fetch: fetchFont, MessageChannel: NodeMessageChannel });
        Object.assign(obsidian, { arrayBufferToBase64: () => 'AAAA' });
        fetchFont.mockClear();
    });

    afterEach(() => {
        Object.assign(window, { MathJax: undefined });
    });

    it('have the fonts of Obsidian inside the page', async () => {
        const html = await drawMathLikeObsidian(PAGE);
        expect(html).toContain('<mjx-container role="math" aria-label="x">x</mjx-container>');
        expect(html).toContain('url("data:font/woff;base64,AAAA")');
        expect(fetchFont).toHaveBeenCalledWith(fontUrl);
        expect(mathJax.texReset).toHaveBeenCalled();
    });

    it('are not drawn again for the same page, if the caller keeps what was drawn', async () => {
        const memory = {};
        const first = await drawMathLikeObsidian(PAGE, { memory });
        expect(await drawMathLikeObsidian(PAGE, { memory })).toBe(first);
        expect(mathJax.tex2chtml).toHaveBeenCalledTimes(1);
    });

    it('give the window its turn while many are drawn', async () => {
        let time = 0;
        const now = jest.spyOn(Date, 'now').mockImplementation(() => (time += 20));
        const html = await drawMathLikeObsidian(`<head></head>${FORMULA.replace('x', 'y')}${FORMULA}${FORMULA.replace('x', 'z')}`);
        now.mockRestore();
        expect(html.match(/<mjx-container/g)).toHaveLength(3);
    });

    it('get fonts from other files of the app, but none from the web', async () => {
        fontUrl = 'app://obsidian.md/lib/mathjax/other.woff';
        await drawMathLikeObsidian(PAGE);
        expect(fetchFont).toHaveBeenCalledWith(fontUrl);

        fetchFont.mockClear();
        fontUrl = 'https://cdn.example.org/mathjax/main.woff';
        await expect(drawMathLikeObsidian(PAGE)).rejects.toThrow('is not a file of Obsidian');
        expect(fetchFont).not.toHaveBeenCalled();
    });

    it('stay as Pandoc has written them without MathJax', async () => {
        Object.assign(window, { MathJax: undefined });
        expect(await drawMathLikeObsidian(PAGE)).toBe(PAGE);
    });
});
