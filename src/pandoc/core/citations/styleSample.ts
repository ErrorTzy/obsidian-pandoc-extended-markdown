import type { SampleLanguage } from './styles';

/** Text with its formatting: `i` for italic, `b` bold, `c` small caps, and `s` superscript. */
export type SampleRun = string | [text: string, marks: string];

/** What a style makes of a citation. */
export interface StyleSample {
    citation: SampleRun[];
    /** The entry in the list of references, or the footnote of a style with notes. */
    entry: SampleRun[];
}

const REFERENCE = `references:
- id: rudin
  type: book
  author:
  - family: Rudin
    given: Walter
  title: Principles of mathematical analysis
  edition: 3
  publisher: McGraw-Hill
  publisher-place: New York
  issued: 1976`;

/** Notes with one citation, from which Pandoc makes the samples. */
export const SAMPLE_NOTES: Record<SampleLanguage, string> = {
    en: `---\n${REFERENCE}\n---\n\nThe proof is standard [@rudin, p. 89].\n`,
    zh: `---\nlang: zh-CN\n${REFERENCE}\n---\n\n证明是标准的 [@rudin, p. 89]。\n`
};

/** The options with which Pandoc makes a sample from the file of a sample note. */
export function sampleArgs(notePath: string, stylePath?: string): string[] {
    return [notePath, '-f', 'markdown', '-t', 'json', '--citeproc', ...(stylePath ? ['--csl', stylePath] : [])];
}

/** A node of Pandoc’s document in JSON. */
interface PandocNode {
    t: string;
    c?: unknown;
}

const MARKS: Record<string, string> = { Emph: 'i', Strong: 'b', SmallCaps: 'c', Superscript: 's' };
const TEXTS: Record<string, string> = { Space: ' ', SoftBreak: ' ', LineBreak: ' ' };

/** Reads the document which Pandoc has made of a sample note, or nothing if it has no reference. */
export function readStyleSample(json: string): StyleSample | undefined {
    const { blocks } = JSON.parse(json) as { blocks: PandocNode[] };
    const notes: PandocNode[] = [];
    const citation = blocks.slice(0, 1).flatMap(block => readRuns(block, notes));
    const entry = notes.length > 0 ?
        [['1', 's'] as SampleRun, ' ', ...readRuns(notes[0])] :
        blocks.slice(1).flatMap(block => readRuns(block));
    return entry.length > 0 ? { citation: joinRuns(citation), entry: joinRuns(entry) } : undefined;
}

/** The text in a node. A note only leaves its number, and goes to `notes`. */
function readRuns(node: PandocNode, notes: PandocNode[] = [], marks = ''): SampleRun[] {
    const { t: type, c: content } = node;
    if (type === 'Str') return [createRun(content as string, marks)];
    if (type in TEXTS) return [createRun(TEXTS[type], marks)];
    if (type === 'Note') {
        notes.push({ t: 'Div', c: content });
        return [createRun('1', 's')];
    }
    if (type === 'Quoted') {
        const [kind, inlines] = content as [PandocNode, PandocNode[]];
        const [open, close] = kind.t === 'DoubleQuote' ? '“”' : '‘’';
        return [createRun(open, marks), ...readChildren(inlines, notes, marks), createRun(close, marks)];
    }
    // The number of an entry is in a block of its own beside the text.
    const isNumber = type === 'Span' && JSON.stringify(content).startsWith('[["",["csl-left-margin"]');
    const runs = readChildren(content, notes, marks + (MARKS[type] ?? ''));
    return isNumber ? [...runs, ' '] : runs;
}

function readChildren(content: unknown, notes: PandocNode[], marks: string): SampleRun[] {
    if (!Array.isArray(content)) return [];
    return content.flatMap((child: unknown) => {
        if (Array.isArray(child)) return readChildren(child, notes, marks);
        const isNode = typeof child === 'object' && child !== null && 't' in child;
        return isNode ? readRuns(child as PandocNode, notes, marks) : [];
    });
}

function createRun(text: string, marks: string): SampleRun {
    return marks ? [text, marks] : text;
}

function joinRuns(runs: SampleRun[]): SampleRun[] {
    const joined: SampleRun[] = [];
    for (const run of runs) {
        const [text, marks] = typeof run === 'string' ? [run, ''] : run;
        const last = joined[joined.length - 1];
        const [lastText, lastMarks] = typeof last === 'string' ? [last, ''] : last ?? ['', undefined];
        if (lastMarks !== marks) joined.push(createRun(text, marks));
        else joined[joined.length - 1] = createRun(lastText + (/\s$/.test(lastText) ? text.trimStart() : text), marks);
    }
    return joined;
}
