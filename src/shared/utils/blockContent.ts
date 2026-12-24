interface ContentLines {
    texts: string[];
    /** Index of the last line which is not blank. */
    lastTextIndex: number;
}

/**
 * The lines of a block which can be nested, such as a fenced div. A line is also part of all
 * blocks around it, but is only kept once, and only joined with others to read the content.
 */
export class BlockContent {
    private endIndex: number | null = null;

    private constructor(
        private readonly lines: ContentLines,
        private readonly startIndex: number
    ) {}

    /** Start the content of a block in another one, which must stay open for longer. */
    static start(parent?: BlockContent): BlockContent {
        const lines = parent?.lines ?? { texts: [], lastTextIndex: -1 };
        return new BlockContent(lines, lines.texts.length);
    }

    /** Add a line to this block, and to all blocks around it. */
    addLine(text: string): void {
        if (text.trim()) {
            this.lines.lastTextIndex = this.lines.texts.length;
        }
        this.lines.texts.push(text);
    }

    end(): void {
        this.endIndex = this.lines.texts.length;
    }

    /** Whether an open block has a line which is not blank. */
    get hasText(): boolean {
        return this.lines.lastTextIndex >= this.startIndex;
    }

    get text(): string {
        return this.lines.texts
            .slice(this.startIndex, this.endIndex ?? this.lines.texts.length)
            .join('\n')
            .trim();
    }
}
