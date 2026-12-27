import { arrayBufferToBase64, loadMathJax } from 'obsidian';

import { drawFormulas, embedMathFonts } from '../../../core';
import type { FormulaMemory } from '../../../core';

/** What Obsidian loads for the formulas of notes. Its types are not public. */
interface ObsidianMathJax {
    tex2chtml(tex: string, options: { display: boolean }): HTMLElement;
    chtmlStylesheet(): HTMLElement;
    /** Forgets the labels of formulas, which would else be there twice. */
    texReset?(): void;
}

export interface MathDrawing {
    /** Of an export which the user can cancel. The page then stays as it is. */
    signal?: AbortSignal;
    /** Kept by the caller, so that the next page with the same formulas is not drawn again. */
    memory?: FormulaMemory;
}

const fonts = new Map<string, Promise<string>>();

/** Draws the formulas of a web page like those of notes, so that the page needs no script for them. */
export async function drawMathLikeObsidian(html: string, { signal, memory }: MathDrawing = {}): Promise<string> {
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
    const result = await drawFormulas(html, draw, css, { pause: giveTurn, signal, memory });
    mathJax.texReset?.();
    return result;
}

/**
 * Lets the window handle what waits for it. A message also arrives soon in a window which is not
 * shown, where a timer can take a second.
 */
function giveTurn(): Promise<void> {
    return new Promise(resolve => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
            port1.close();
            resolve();
        };
        port2.postMessage(undefined);
    });
}

function loadFont(url: string): Promise<string> {
    const known = fonts.get(url) ?? readAsDataUrl(url);
    fonts.set(url, known);
    known.catch(() => fonts.delete(url));
    return known;
}

/** The fonts are files of Obsidian itself. One on the web is refused, as an export downloads nothing. */
async function readAsDataUrl(url: string): Promise<string> {
    const { origin, protocol } = new URL(url, window.location.href);
    if (/^https?:$/.test(protocol) && origin !== window.location.origin) {
        throw new Error(`The font at ${url} is not a file of Obsidian.`);
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Obsidian has no font at ${url}.`);
    return `data:font/woff;base64,${arrayBufferToBase64(await response.arrayBuffer())}`;
}
