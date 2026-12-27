import { readNoteText } from '../utils/noteText';
import { inferTargetFormat } from './targetFormat';
import type { ExportVariables, PandocExportProfile } from '../export/types';

/** An extension of Pandoc which is off for `markdown`, although Obsidian knows its syntax. */
interface NoteExtension {
    name: string;
    isUsedIn: (text: string, targetFormat: string) => boolean;
}

const LATEX_FORMATS = ['pdf', 'latex', 'beamer'];
const HIGHLIGHT = /==(?=\S)([^=\n]+)==/g;
/** Below text, Obsidian only starts a numbered list with 1. Other numbers there are text, like a year. */
const LIST_ITEM = /^ {0,3}(?:[-*+]|0{0,8}1[.)])[ \t]+\S/;

/** Without more brackets inside, so that a long line of them is read once. */
const WIKILINK = /\[\[[^[\]\n]+\]\]/;
/** At the start of a line, after a space, or in brackets which are not those of a link. */
const BARE_ADDRESS = /(?:^|\s|(?:^|[^\]])\()https?:\/\/[^\s<>)]/m;

const NOTE_EXTENSIONS: NoteExtension[] = [
    { name: 'wikilinks_title_after_pipe', isUsedIn: text => WIKILINK.test(text) },
    { name: 'mark', isUsedIn: canUseMarks },
    { name: 'autolink_bare_uris', isUsedIn: text => BARE_ADDRESS.test(text) },
    { name: 'lists_without_preceding_blankline', isUsedIn: hasListAfterText }
];

/** The format with which Pandoc reads a note: its Markdown, and what else the note uses. Code is not looked at. */
export function detectNoteFormat(source: string, to: string): string {
    const text = readNoteText(source).prose;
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
