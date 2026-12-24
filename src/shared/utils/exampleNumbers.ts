import type { PandocBlockContainer, PandocBlockOptions } from '../tables/blockWalker';
import type { PandocTable } from '../tables/types';

import { getPandocTableContents } from '../rendering/tableRenderer';
import { walkPandocBlocks } from '../tables/blockWalker';
import { createDocumentLines } from '../tables/documentTables';
import { skipBlankLines } from '../tables/sourceLines';
import { parseTaskCheckboxPrefix } from './listContext';

/** An item of an example list, with the number which Pandoc gives it. */
export interface NumberedExample {
    /** Index of its line, or of the first line of the table which it is in. */
    line: number;
    /** Which content of the table it is in, in the order of `getPandocTableContents`. */
    cell?: number;
    /** Empty for an item without a label. */
    label: string;
    content: string;
    number: number;
    /** Whether an earlier item has the same label, and therefore the same number. */
    isDuplicate: boolean;
}

type TablePosition = Pick<NumberedExample, 'line' | 'cell'>;

const EXAMPLE_ITEM = /^ {0,3}\(?@([A-Za-z0-9_-]*)[.)](\s+|$)/;

/** The examples of a document, by their positions and labels. */
export class DocumentExamples {
    private readonly byLine: ReadonlyMap<number, NumberedExample>;
    private readonly byLabel: ReadonlyMap<string, NumberedExample>;

    private constructor(readonly all: readonly NumberedExample[]) {
        this.byLine = new Map(all.filter(({ cell }) => cell === undefined)
            .map(example => [example.line, example]));
        this.byLabel = new Map(all.filter(({ label, isDuplicate }) => label && !isDuplicate)
            .map(example => [example.label, example]));
    }

    /** Number the examples, which only have an order in the source. */
    static read(text: string, options: PandocBlockOptions): DocumentExamples {
        return new DocumentExamples(text.includes('(@')
            ? new ExampleCounter(options).read(text.split('\n'))
            : []);
    }

    /** Get the example which starts on a line, unless it is in a table. */
    getAt(line: number): NumberedExample | null {
        return this.byLine.get(line) ?? null;
    }

    /** Get the example which references with a label refer to. */
    getLabeled(label: string): NumberedExample | null {
        return this.byLabel.get(label) ?? null;
    }

    /** Get the examples in a range of lines, without those in tables. */
    getInLines(startLine: number, endLine: number): NumberedExample[] {
        const lines = this.byLine.size > 0 ? endLine - startLine + 1 : 0;
        return Array.from({ length: lines }, (_, index) => this.getAt(startLine + index) ?? [])
            .flat();
    }

    /** Get the examples in the table which starts on a line, in reading order. */
    getInTable(startLine: number): NumberedExample[] {
        return this.all.filter(({ line, cell }) => line === startLine && cell !== undefined);
    }
}

class ExampleCounter {
    private readonly examples: NumberedExample[] = [];
    private readonly numbers = new Map<string, number>();
    private nextNumber = 1;

    constructor(private readonly options: PandocBlockOptions) {}

    read(lines: readonly string[]): NumberedExample[] {
        this.walk(lines);
        return this.examples;
    }

    private walk(lines: readonly string[], position?: TablePosition): void {
        /** The line after the last example of a container, where its list may continue. */
        const listEnds = new WeakMap<PandocBlockContainer, number>();
        walkPandocBlocks(createDocumentLines(lines), this.options, {
            onListItem: (container, start, end) => {
                const match = container.texts[start].match(EXAMPLE_ITEM);
                const continuesList = listEnds.get(container) === start;
                // Within other lists, Pandoc only accepts a list which starts with the number one.
                if (match && (continuesList || !container.inList || this.nextNumber === 1)) {
                    const [marker, label, space] = match;
                    const content = container.texts[start].slice(marker.length);
                    this.add({
                        ...position ?? { line: container.lines[start].line },
                        label,
                        content: (parseTaskCheckboxPrefix(space, content)?.content ?? content).trim()
                    });
                    listEnds.set(container, skipBlankLines(container.texts, end + 1));
                }
            },
            onTable: (container, table) => this.readTable(
                table, position ?? { line: container.lines[table.startLine].line })
        });
    }

    /** Only the cells of some tables have blocks, which can also be tables. */
    private readTable(table: PandocTable, { line, cell }: TablePosition): void {
        getPandocTableContents(table).forEach(({ source, blocks }, index) => {
            if (blocks && source.includes('@')) {
                this.walk(source.split('\n'), { line, cell: cell ?? index });
            }
        });
    }

    private add(example: Omit<NumberedExample, 'number' | 'isDuplicate'>): void {
        const known = this.numbers.get(example.label);
        const number = known ?? this.nextNumber++;
        if (example.label) {
            this.numbers.set(example.label, number);
        }
        this.examples.push({ ...example, number, isDuplicate: known !== undefined });
    }
}
