import { Text } from '@codemirror/state';

import type { ContainedTableLines } from '../../shared/document/documentTables';
import type { PandocTablePosition } from '../../shared/tables/types';

import { getRawColumn } from '../../shared/document/documentTables';
import { expandTabs } from '../../shared/blocks/sourceLines';

export interface TableSourceEdit {
    changes: { from: number; to: number; insert: string } | null;
    /** Offset in the changed document of a position in the new lines. */
    locate: (position: PandocTablePosition) => number;
}

/** Maps the lines of a table, without the markup of their container, to the document. */
export class TableSourceMap {
    private readonly rawLines: string[];
    readonly from: number;
    readonly to: number;

    constructor(
        private readonly doc: Text,
        /** One-based number of the first line of the table. */
        private readonly startLine: number,
        private readonly contained: ContainedTableLines
    ) {
        this.rawLines = contained.texts.map((_, index) => doc.line(startLine + index).text);
        this.from = doc.line(startLine).from;
        this.to = doc.line(startLine + this.rawLines.length - 1).to;
    }

    /** Position in the table of a document offset within its lines. */
    find(offset: number): PandocTablePosition {
        const line = this.doc.lineAt(Math.max(this.from, Math.min(offset, this.to)));
        const index = line.number - this.startLine;
        const column = expandTabs(line.text.slice(0, Math.max(0, offset - line.from))).length;
        return { line: index, column: Math.max(0, column - this.contained.offsets[index]) };
    }

    /** Document offset of a position in the table. */
    locate(position: PandocTablePosition): number {
        return this.createLocator(this.rawLines, this.contained.offsets)(position);
    }

    /** Replace the lines of the table. Lines which stay the same keep their raw text. */
    createEdit(lines: readonly string[]): TableSourceEdit {
        const { texts, offsets } = this.contained;
        const shortest = Math.min(lines.length, texts.length);
        let leading = 0;
        while (leading < shortest && lines[leading] === texts[leading]) {
            leading++;
        }
        let trailing = 0;
        while (trailing < shortest - leading &&
            lines[lines.length - 1 - trailing] === texts[texts.length - 1 - trailing]) {
            trailing++;
        }

        const newOffsets: number[] = [];
        const rawLines = lines.map((text, index) => {
            const isTrailing = index >= lines.length - trailing;
            if (index < leading || isTrailing) {
                const oldIndex = isTrailing ? index - lines.length + texts.length : index;
                newOffsets.push(offsets[oldIndex]);
                return this.rawLines[oldIndex];
            }
            const prefix = this.getPrefix(index, texts.length - trailing);
            newOffsets.push(prefix.length);
            return `${prefix}${text}`.trimEnd();
        });
        return {
            changes: createMinimalChange(
                this.from,
                this.rawLines.join('\n'),
                rawLines.join('\n')
            ),
            locate: this.createLocator(rawLines, newOffsets)
        };
    }

    private createLocator(
        rawLines: readonly string[],
        offsets: readonly number[]
    ): (position: PandocTablePosition) => number {
        return ({ line, column }) => {
            const index = Math.max(0, Math.min(line, rawLines.length - 1));
            const lineStart = rawLines
                .slice(0, index)
                .reduce((offset, text) => offset + text.length + 1, this.from);
            return lineStart + getRawColumn(rawLines[index], offsets[index] + column);
        };
    }

    /** Container markup of a new line, taken from the line which it replaces if possible. */
    private getPrefix(index: number, replacedEnd: number): string {
        const { texts } = this.contained;
        const hasText = (line: number): boolean => texts[line].trim() !== '';
        if (index === 0 || (index < replacedEnd && hasText(index))) {
            return this.getRawPrefix(index);
        }
        const continuation = texts.findIndex((_, line) => line > 0 && hasText(line));
        // A list marker only belongs to the first line.
        return continuation > 0
            ? this.getRawPrefix(continuation)
            : this.getRawPrefix(0).replace(/[^>\s]/g, ' ');
    }

    private getRawPrefix(index: number): string {
        return expandTabs(this.rawLines[index]).slice(0, this.contained.offsets[index]);
    }
}

function createMinimalChange(
    offset: number,
    before: string,
    after: string
): TableSourceEdit['changes'] {
    if (before === after) {
        return null;
    }
    const shortest = Math.min(before.length, after.length);
    let start = 0;
    while (start < shortest && before[start] === after[start]) {
        start++;
    }
    let end = 0;
    while (end < shortest - start &&
        before[before.length - 1 - end] === after[after.length - 1 - end]) {
        end++;
    }
    return {
        from: offset + start,
        to: offset + before.length - end,
        insert: after.slice(start, after.length - end)
    };
}
