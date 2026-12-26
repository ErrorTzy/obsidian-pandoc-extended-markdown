import { arrayBufferToBase64, loadMathJax } from 'obsidian';

import { drawFormulas, embedMathFonts } from '../../../core';

/** What Obsidian loads for the formulas of notes. Its types are not public. */
interface ObsidianMathJax {
    tex2chtml(tex: string, options: { display: boolean }): HTMLElement;
    chtmlStylesheet(): HTMLElement;
    /** Forgets the labels of formulas, which would else be there twice. */
    texReset?(): void;
}

const fonts = new Map<string, Promise<string>>();

/** Draws the formulas of a web page like those of notes, so that the page needs no script for them. */
export async function drawMathLikeObsidian(html: string): Promise<string> {
    await loadMathJax();
    const { MathJax: mathJax } = window as unknown as { MathJax?: ObsidianMathJax };
    if (!mathJax?.tex2chtml) return html;

    mathJax.texReset?.();
    const draw = (tex: string, isDisplay: boolean) => {
        try {
            const element = mathJax.tex2chtml(tex, { display: isDisplay });
            element.setAttribute('role', 'math');
            element.setAttribute('aria-label', tex.trim());
            return element.outerHTML;
        } catch {
            return undefined;
        }
    };
    const css = (drawn: string) => embedMathFonts(mathJax.chtmlStylesheet().textContent ?? '', drawn, loadFont);
    const result = await drawFormulas(html, draw, css);
    mathJax.texReset?.();
    return result;
}

function loadFont(url: string): Promise<string> {
    const known = fonts.get(url) ?? readAsDataUrl(url);
    fonts.set(url, known);
    known.catch(() => fonts.delete(url));
    return known;
}

/** The fonts are files of Obsidian itself. */
async function readAsDataUrl(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Obsidian has no font at ${url}.`);
    return `data:font/woff;base64,${arrayBufferToBase64(await response.arrayBuffer())}`;
}
