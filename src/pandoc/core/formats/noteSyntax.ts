import { inferTargetFormat } from './targetFormat';
import type { ExportVariables, PandocExportProfile } from '../export/types';

/** An extension of Pandoc which is off for `markdown`, although Obsidian knows its syntax. */
interface NoteExtension {
    name: string;
    isUsedIn: (text: string, targetFormat: string) => boolean;
}

const LATEX_FORMATS = ['pdf', 'latex', 'beamer'];
const HIGHLIGHT = /==(?=\S)([^=\n]+)==/g;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+\S/;

const NOTE_EXTENSIONS: NoteExtension[] = [
    { name: 'wikilinks_title_after_pipe', isUsedIn: text => /\[\[[^\]\n]+\]\]/.test(text) },
    { name: 'mark', isUsedIn: canUseMarks },
    { name: 'autolink_bare_uris', isUsedIn: text => /(?:^|[\s(])https?:\/\/[^\s<>)]+/m.test(text.replace(/\]\([^)\n]*\)/g, ' ')) },
    { name: 'lists_without_preceding_blankline', isUsedIn: hasListAfterText }
];

/** The format with which Pandoc reads a note: its Markdown, and what else the note uses. */
export function detectNoteFormat(source: string, to: string): string {
    const text = withoutCode(source);
    const targetFormat = inferTargetFormat(to);
    const used = NOTE_EXTENSIONS.filter(({ isUsedIn }) => isUsedIn(text, targetFormat));
    return ['markdown', ...used.map(({ name }) => name)].join('+');
}

/** The variables for a certain note, with the format which fits it. Without its text, they stay the same. */
export function withNoteFormat<T extends ExportVariables>(
    variables: T,
    { to }: Pick<PandocExportProfile, 'to'>,
    source: string | undefined
): T {
    return source === undefined ? variables : { ...variables, fromFormat: detectNoteFormat(source, to) };
}

/** The LaTeX package for highlights fails for text such as Chinese. */
function canUseMarks(text: string, targetFormat: string): boolean {
    const marks = [...text.matchAll(HIGHLIGHT)].map(([, content]) => content);
    const isPlain = marks.every(content => /^[\x20-\x7e]+$/.test(content) && !/[$`\\[\]]/.test(content));
    return marks.length > 0 && (isPlain || !LATEX_FORMATS.includes(targetFormat));
}

/** Obsidian starts a list without an empty line before it, unlike Pandoc. */
function hasListAfterText(text: string): boolean {
    const lines = text.split('\n');
    return lines.some((line, index) => {
        const previous = lines[index - 1]?.trim();
        return LIST_ITEM.test(line) && !!previous && !/^(?:[-*+>|#:]|\d{1,9}[.)]|---)/.test(previous);
    });
}

/** Keeps the lines, as text around code can start a list. */
function withoutCode(source: string): string {
    return source
        .replace(/\r\n?/g, '\n')
        .replace(/^---\n[\s\S]*?\n(?:---|\.\.\.)(?=\n|$)/, '')
        .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\1[`~]*[ \t]*(?=\n|$)|$)/gm, '\n')
        .replace(/(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, ' ');
}
