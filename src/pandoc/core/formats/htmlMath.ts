/** Draws a formula as HTML, or returns nothing if it cannot. */
export type FormulaRenderer = (tex: string, isDisplay: boolean) => string | undefined;

const MATHML = /<math\b([^>]*)>(?:(?!<\/math>)[\s\S])*?<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>\s*<\/semantics>\s*<\/math>/g;
/** What Pandoc writes for a formula which it cannot turn into MathML. */
const PLAIN_MATH = /<span\s+class="math (inline|display)">(\${1,2})([\s\S]*?)\2<\/span>/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

/** Replaces the formulas which Pandoc has written. `css` is asked for afterwards, if there was one. */
export async function drawFormulas(
    html: string,
    draw: FormulaRenderer,
    css: (drawn: string) => Promise<string>
): Promise<string> {
    const drawn: string[] = [];
    const replace = (original: string, tex: string, isDisplay: boolean) => {
        const result = draw(decodeEntities(tex), isDisplay);
        if (result === undefined) return original;
        drawn.push(result);
        return result;
    };
    const body = html
        .replace(MATHML, (original: string, attributes: string, tex: string) =>
            replace(original, tex, /display="block"/.test(attributes)))
        .replace(PLAIN_MATH, (original: string, kind: string, _marks: string, tex: string) =>
            replace(original, tex, kind === 'display'));
    if (drawn.length === 0) return html;

    const style = `<style>\n${await css(drawn.join(''))}\n</style>\n`;
    const headEnd = body.indexOf('</head>');
    return headEnd < 0 ? style + body : body.slice(0, headEnd) + style + body.slice(headEnd);
}

function decodeEntities(text: string): string {
    return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (entity: string, decimal?: string, hex?: string, name: string = '') => {
        if (decimal) return String.fromCodePoint(Number(decimal));
        if (hex) return String.fromCodePoint(parseInt(hex, 16));
        return ENTITIES[name] ?? entity;
    });
}
