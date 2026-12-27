/** The parts of a note for those who guess from its text what an export needs. */
export interface NoteText {
    /** The properties with the lines around them, or nothing. */
    properties: string;
    /** The rest without code. A block of code leaves an empty line, and code in a line a space. */
    prose: string;
    /** What is in the fenced blocks of code, without the lines of their marks. */
    codeBlocks: string[];
    /** The code in lines of text, without its backticks. */
    inlineCode: string[];
}

interface Fence {
    mark: string;
    length: number;
    /** What follows the marks in their line. */
    rest: string;
}

/** Code can be in a list or a quote. The marks are a whole run, so that a long line of them is read once. */
const FENCE_LINE = /^[ \t>]*(`{3,}|~{3,})([\s\S]*)$/;
const PROPERTIES_START = /^---[ \t]*\n(?![ \t]*(?:\n|$))/;
const PROPERTIES_END = /^(?:---|\.\.\.)[ \t]*$/gm;

/** The text without a byte order mark and with `\n` at the end of each line, as Windows has other ones. */
export function normalizeNoteText(text: string): string {
    return text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
}

/**
 * Takes a note apart, in a time which grows with its length. Code is fenced or between backticks, as
 * Obsidian shows it. A fenced block without an end goes on to the end of the note.
 */
export function readNoteText(source: string): NoteText {
    const { properties, body } = splitProperties(normalizeNoteText(source));
    const prose: string[] = [];
    const codeBlocks: string[] = [];
    const inlineCode: string[] = [];
    let open: { fence: Fence; lines: string[] } | undefined;
    const close = () => {
        codeBlocks.push(open!.lines.join('\n'));
        // Keeps the text around the code apart.
        prose.push('');
        open = undefined;
    };

    for (const line of body.split('\n')) {
        const fence = readFence(line);
        if (open) {
            if (fence && closes(fence, open.fence)) close();
            else open.lines.push(line);
        } else if (fence && opens(fence)) open = { fence, lines: [] };
        else prose.push(takeInlineCode(line, inlineCode));
    }
    if (open) close();
    return { properties, prose: prose.join('\n'), codeBlocks, inlineCode };
}

/** Like Pandoc: properties start the note, have no empty first line, and end with `---` or `...`. */
function splitProperties(text: string): { properties: string; body: string } {
    const start = PROPERTIES_START.exec(text);
    if (!start) return { properties: '', body: text };

    PROPERTIES_END.lastIndex = start[0].length;
    const end = PROPERTIES_END.exec(text);
    if (!end) return { properties: '', body: text };
    const bodyStart = Math.min(text.length, end.index + end[0].length + 1);
    return { properties: text.slice(0, bodyStart), body: text.slice(bodyStart) };
}

function readFence(line: string): Fence | undefined {
    if (!line.includes('```') && !line.includes('~~~')) return undefined;
    const match = FENCE_LINE.exec(line);
    return match ? { mark: match[1][0], length: match[1].length, rest: match[2] } : undefined;
}

/** Backticks with more of them in their line are code in a line. */
function opens({ mark, rest }: Fence): boolean {
    return mark === '~' || !rest.includes('`');
}

function closes(fence: Fence, opening: Fence): boolean {
    return fence.mark === opening.mark && fence.length >= opening.length && fence.rest.trim() === '';
}

/** Code ends with as many backticks as it starts with. Returns the line with a space in its place. */
function takeInlineCode(line: string, code: string[]): string {
    if (!line.includes('`')) return line;
    const runs = findBacktickRuns(line);
    const ends = findEnds(runs.map(({ start, end }) => end - start));
    let text = '';
    let position = 0;
    for (let index = 0; index < runs.length; index += 1) {
        const end = ends[index];
        if (end === undefined) continue;
        code.push(line.slice(runs[index].end, runs[end].start));
        text += `${line.slice(position, runs[index].start)} `;
        position = runs[end].end;
        index = end;
    }
    return text + line.slice(position);
}

function findBacktickRuns(line: string): Array<{ start: number; end: number }> {
    const runs = [];
    for (let start = line.indexOf('`'); start >= 0;) {
        let end = start + 1;
        while (line[end] === '`') end += 1;
        runs.push({ start, end });
        start = line.indexOf('`', end);
    }
    return runs;
}

/** For each run of backticks the next one of its length. From the right, so that no run is looked at twice. */
function findEnds(lengths: number[]): Array<number | undefined> {
    const next = new Map<number, number>();
    const ends: Array<number | undefined> = [];
    for (let index = lengths.length - 1; index >= 0; index -= 1) {
        ends[index] = next.get(lengths[index]);
        next.set(lengths[index], index);
    }
    return ends;
}
