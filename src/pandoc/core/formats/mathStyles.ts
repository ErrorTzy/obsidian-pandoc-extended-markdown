const FONT_FACE = /@font-face[^{]*\{[^}]*\}/g;
/** The families of brackets and arrows which are put together from several characters. */
const STRETCHY_FAMILIES = ['MJXTEX-S1', 'MJXTEX-S4', 'MJXTEX-A'];

/**
 * The styles of MathJax with the fonts inside, and only those which the formulas in `html` use.
 * `loadFont` returns the data of a font as a URL.
 */
export async function embedMathFonts(
    css: string,
    html: string,
    loadFont: (url: string) => Promise<string>
): Promise<string> {
    const families = usedFamilies(html);
    const faces = await Promise.all((css.match(FONT_FACE) ?? []).map(async face => {
        const family = /font-family:\s*["']?([\w-]+)/.exec(face)?.[1] ?? '';
        const url = /url\(["']?([^"')]+)["']?\)/.exec(face)?.[1];
        if (!families.has(family) || !url) return '';
        const data = await loadFont(url);
        return `@font-face {${face.slice(face.indexOf('{') + 1).replace(url, () => data)}`;
    }));
    return [css.replace(FONT_FACE, '').trim(), ...faces.filter(Boolean)].join('\n');
}

function usedFamilies(html: string): Set<string> {
    const variants = [...html.matchAll(/\bTEX-([A-Z]+\d?)\b/g)].map(([, name]) => `MJXTEX-${name}`);
    return new Set(['MJXZERO', 'MJXTEX', ...variants, ...(html.includes('<mjx-stretchy') ? STRETCHY_FAMILIES : [])]);
}
