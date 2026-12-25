/** Predicts the text which Obsidian shows for inline source, without its markup. */
import { BracketReader, MAX_BRACKET_DEPTH } from './bracketReader';
import { getWikilinkEnd, getWikilinkTextStart, readInlineChunk } from './inlineChunks';
import { OBJECT_REPLACEMENT } from './inlineContent';
import { getNoteReferenceEnd } from './noteReferences';

export interface ShownText {
    text: string;
    /** The source offset of each character. */
    offsets: number[];
}

/** Hidden by Obsidian, although it is text for Pandoc. */
const COMMENT = /^%%[\s\S]*?%%/;

/**
 * Brackets stay in the text, even those of links. Return the text itself first,
 * and then the text of each inline note, which Obsidian moves to the end.
 */
export function getShownTexts(source: string): ShownText[] {
    const reader = new RenderedTextReader(source);
    reader.read(0, source.length);
    return [reader.rendered, ...reader.notes];
}

class RenderedTextReader {
    readonly rendered: ShownText = { text: '', offsets: [] };
    readonly notes: ShownText[] = [];

    constructor(
        private readonly source: string,
        private readonly brackets = new BracketReader(source),
        /** The number of brackets around the text which is read. */
        private depth = 0
    ) {}

    read(from: number, to: number): void {
        for (let offset = from; offset < to;) {
            offset = this.readInline(offset, to);
        }
    }

    /** Return the offset after the construct at an offset. */
    private readInline(offset: number, to: number): number {
        const { source } = this;
        const end = source[offset] === '['
            ? this.readBracket(offset, to)
            : this.readMarkedBracket(offset, to) ?? this.readChunk(offset, to);
        if (end !== null) {
            return end;
        }
        this.add(source[offset], offset);
        return offset + 1;
    }

    /** Read a note like `^[text]`, or an image. */
    private readMarkedBracket(offset: number, to: number): number | null {
        const { source, brackets } = this;
        const marker = source[offset];
        if ((marker !== '^' && marker !== '!') || source[offset + 1] !== '[' ||
            this.depth === MAX_BRACKET_DEPTH) {
            return null;
        }
        const end = marker === '^' ? brackets.getBracketEnd(offset + 1) : this.getImageEnd(offset);
        if (end === null || end > to) {
            return null;
        }
        this.add(OBJECT_REPLACEMENT, offset);
        if (marker === '^') {
            const note = new RenderedTextReader(source, brackets, this.depth + 1);
            note.read(offset + 2, end - 1);
            this.notes.push(note.rendered, ...note.notes);
        }
        return end;
    }

    private getImageEnd(offset: number): number | null {
        const { source, brackets } = this;
        const end = brackets.getBracketEnd(offset + 1);
        return getWikilinkEnd(source, offset) ??
            (end === null ? null : brackets.readLinkTarget(end)?.end ?? null);
    }

    private readBracket(offset: number, to: number): number | null {
        const { source, brackets } = this;
        if (this.depth === MAX_BRACKET_DEPTH) {
            return null;
        }
        const noteEnd = getNoteReferenceEnd(source, offset);
        if (noteEnd !== null && noteEnd <= to) {
            this.add(OBJECT_REPLACEMENT, offset);
            return noteEnd;
        }
        const wikilinkEnd = getWikilinkEnd(source, offset);
        if (wikilinkEnd !== null && wikilinkEnd <= to) {
            this.readLinkText(getWikilinkTextStart(source, offset, wikilinkEnd), wikilinkEnd - 2, offset, wikilinkEnd);
            return wikilinkEnd;
        }
        const end = brackets.getBracketEnd(offset);
        const linkEnd = end === null ? null : brackets.readLinkTarget(end)?.end ?? null;
        if (end === null || linkEnd === null || linkEnd > to) {
            return null;
        }
        this.readLinkText(offset + 1, end - 1, offset, end);
        return linkEnd;
    }

    /** Read the text of a link between its brackets, which are at the given offsets. */
    private readLinkText(from: number, to: number, bracketFrom: number, bracketEnd: number): void {
        this.add('[', bracketFrom);
        this.depth++;
        this.read(from, to);
        this.depth--;
        this.add(']', bracketEnd - 1);
    }

    private readChunk(offset: number, to: number): number | null {
        const comment = this.source[offset] === '%'
            ? this.source.slice(offset, to).match(COMMENT)?.[0]
            : undefined;
        if (comment) {
            return offset + comment.length;
        }
        const chunk = readInlineChunk(this.source, offset);
        if (!chunk || chunk.end > to) {
            return null;
        }
        switch (chunk.kind) {
            case 'code':
            case 'math':
                this.add(OBJECT_REPLACEMENT, offset);
                break;
            case 'escape':
                this.add(this.source.slice(offset + 1, chunk.end), offset + 1);
                break;
            case 'tex':
                // Obsidian shows a command as it is, unlike Pandoc.
                this.add(this.source.slice(offset, chunk.end), offset);
                break;
        }
        return chunk.end;
    }

    private add(text: string, offset: number): void {
        for (let index = 0; index < text.length; index++) {
            this.rendered.text += text[index];
            this.rendered.offsets.push(offset + index);
        }
    }
}
