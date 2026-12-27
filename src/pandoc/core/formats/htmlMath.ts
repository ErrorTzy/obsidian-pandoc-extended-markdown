/** Draws a formula as HTML, or returns nothing if it cannot. */
export type FormulaRenderer = (tex: string, isDisplay: boolean) => string | undefined;

/** The page which was drawn last. A caller keeps it for the next page, which a preview makes after every change. */
export interface FormulaMemory {
    last?: { formulas: string; drawn: string[]; style: string };
}

export interface FormulaOptions {
    /** Lets the window do other work. Without it, all formulas are drawn at once. */
    pause?: () => Promise<void>;
    /** Of an export which the user can cancel. The page then stays as it is. */
    signal?: AbortSignal;
    memory?: FormulaMemory;
}

interface Formula {
    start: number;
    end: number;
    tex: string;
    isDisplay: boolean;
}

const MATHML = /<math\b([^>]*)>(?:(?!<\/math>)[\s\S])*?<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>\s*<\/semantics>\s*<\/math>/g;
/** What Pandoc writes for a formula which it cannot turn into MathML. */
const PLAIN_MATH = /<span\s+class="math (inline|display)">(\${1,2})([\s\S]*?)\2<\/span>/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
/** A formula with one of these can get a number or a name, so that the same text looks different the next time. */
const NUMBERS = /\\(?:begin|tag|label|ref|eqref)\b/;
/** After one of these, the same text can mean something else. */
const DEFINES = /\\(?:(?:re)?newcommand|providecommand|[egx]?def|let|(?:re)?newenvironment|DeclareMathOperator|require)\b/;
/** After this time of drawing, other work of the window gets its turn. */
const TURN_MS = 12;

/**
 * Replaces the formulas which Pandoc has written. `css` is asked for afterwards, if there was one.
 * Drawing takes about a millisecond for each formula, so it is done in turns, and not again for a
 * page with the same formulas.
 */
export async function drawFormulas(
    html: string,
    draw: FormulaRenderer,
    css: (drawn: string) => Promise<string>,
    { memory, ...options }: FormulaOptions = {}
): Promise<string> {
    const formulas = findFormulas(html);
    if (formulas.length === 0) return html;

    const id = JSON.stringify(formulas.map(({ tex, isDisplay }) => [tex, isDisplay]));
    if (memory?.last?.formulas === id) return insertFormulas(html, formulas, memory.last.drawn, memory.last.style);

    const drawn = await drawInTurns(formulas, draw, options);
    if (!drawn || drawn.every(result => result === undefined)) return html;
    const style = `<style>\n${await css(drawn.join(''))}\n</style>\n`;
    // What could not be drawn may work the next time.
    if (memory && isComplete(drawn)) memory.last = { formulas: id, drawn, style };
    return insertFormulas(html, formulas, drawn, style);
}

/** In the order of the page, as a formula can refer to the number of an earlier one. */
function findFormulas(html: string): Formula[] {
    const found = [
        ...Array.from(html.matchAll(MATHML), match => toFormula(match, match[2], /display="block"/.test(match[1]))),
        ...Array.from(html.matchAll(PLAIN_MATH), match => toFormula(match, match[3], match[1] === 'display'))
    ].sort((a, b) => a.start - b.start);
    // A formula inside another one is part of its text.
    return found.filter((formula, index) => index === 0 || formula.start >= found[index - 1].end);
}

function toFormula(match: RegExpMatchArray, tex: string, isDisplay: boolean): Formula {
    const start = match.index ?? 0;
    return { start, end: start + match[0].length, tex: decodeEntities(tex), isDisplay };
}

/** Returns nothing if the export was cancelled. */
async function drawInTurns(
    formulas: Formula[],
    draw: FormulaRenderer,
    { pause, signal }: FormulaOptions
): Promise<Array<string | undefined> | undefined> {
    const canShare = !formulas.some(({ tex }) => DEFINES.test(tex));
    const shared = new Map<string, string | undefined>();
    const drawn: Array<string | undefined> = [];
    let turnStart = Date.now();
    for (const { tex, isDisplay } of formulas) {
        if (pause && Date.now() - turnStart >= TURN_MS) {
            await pause();
            turnStart = Date.now();
        }
        if (signal?.aborted) return undefined;

        const id = `${isDisplay} ${tex}`;
        const isShared = canShare && !NUMBERS.test(tex);
        const result = isShared && shared.has(id) ? shared.get(id) : draw(tex, isDisplay);
        if (isShared) shared.set(id, result);
        drawn.push(result);
    }
    return drawn;
}

function isComplete(drawn: Array<string | undefined>): drawn is string[] {
    return drawn.every(result => result !== undefined);
}

/** A formula which could not be drawn stays as Pandoc has written it. */
function insertFormulas(html: string, formulas: Formula[], drawn: Array<string | undefined>, style: string): string {
    const parts: string[] = [];
    let position = 0;
    formulas.forEach(({ start, end }, index) => {
        parts.push(html.slice(position, start), drawn[index] ?? html.slice(start, end));
        position = end;
    });
    const body = parts.join('') + html.slice(position);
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
