/**
 * Shows the lists which Obsidian does not know in an element without a source, such as a callout in
 * the editor or the cell of a table. Obsidian makes text of them, whose lines are read like a source.
 * As they have lost their indentation, an item only has the lines which directly follow it.
 */
import type { PandocBlockContainer } from '../../../shared/blocks/blockWalker';
import type { DefinitionItem } from '../../../shared/document/documentDefinitions';
import type { ReadingModeContext } from '../../pipeline/context';
import type { RenderedLine } from '../../utils/renderedLines';
import type { ExampleItem } from '../example-lists/exampleNumbering';
import type { SourceList, SourceListItem } from './sourceLists';

import { createDefinitionListElement } from '../../../shared/rendering/definitionListElement';
import { isInlineParagraph } from '../../../shared/rendering/inlineParagraphs';
import { walkPandocBlocks } from '../../../shared/blocks/blockWalker';
import { createFragmentLines, getRawColumn } from '../../../shared/document/documentTables';
import { isBlankLine } from '../../../shared/blocks/sourceLines';
import { DefinitionListFinder } from '../../../shared/document/documentDefinitions';
import { BLOCK_ELEMENTS, OBJECT_REPLACEMENT, isElement, isText } from '../../../shared/inline/inlineContent';
import { parseTaskCheckboxPrefix, stripTaskCheckboxFromContent } from '../../../shared/lists/taskCheckbox';
import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { findTextCandidates } from '../../utils/domUtils';
import { joinRenderedLines, readRenderedLines } from '../../utils/renderedLines';
import { isInEmbed } from '../../utils/sectionContent';
import { numberExample } from '../example-lists/exampleItems';
import { createExtendedList } from './listElement';
import { ListFinder } from './sourceLists';
import { appendExtendedListItemContent } from './taskListItem';

/** Text whose lines belong together: that of a list item, or paragraphs next to each other. */
interface TextRun {
    lines: readonly RenderedLine[];
    isInItem: boolean;
    /** Show some lines which are in no list. The end is exclusive. */
    createText(start: number, end: number): Node[];
    replace(content: readonly Node[]): void;
}

interface FoundList {
    /** Its last line in the container. */
    end: number;
    create: () => HTMLElement;
}

/** What Obsidian puts before the text of a list item. */
const LIST_INDICATORS = '.list-bullet, .list-collapse-indicator';
const BLOCKS = `${BLOCK_ELEMENTS}, pre`;
const BLANK_LINE: RenderedLine = { text: '', nodes: [], lineBreak: [] };

export function showRenderedLists(context: ReadingModeContext): void {
    if (context.sectionInfo || context.shownSource !== undefined) {
        // These lists were rendered from the source.
        return;
    }
    getTextRuns(context.element).forEach(run => {
        const content = new RenderedListReader(run, context).createContent();
        if (content) {
            run.replace(content);
        }
    });
}

function getTextRuns(root: HTMLElement): TextRun[] {
    const paragraphs: HTMLElement[][] = [];
    const items: HTMLElement[] = [];
    // An embedded note is processed on its own, with its own examples.
    const hasEmbeds = root.querySelector('.internal-embed') !== null;
    for (const element of findTextCandidates(root, 'p, li') as HTMLElement[]) {
        if (isInlineParagraph(element) || (hasEmbeds && isInEmbed(element, root))) {
            continue;
        }
        const last = paragraphs[paragraphs.length - 1];
        if (element.tagName === 'LI') {
            items.push(element);
        } else if (last && last[last.length - 1] === element.previousElementSibling) {
            last.push(element);
        } else {
            paragraphs.push([element]);
        }
    }
    return [...paragraphs.map(createParagraphRun), ...items.map(createItemRun)];
}

function createParagraphRun(paragraphs: readonly HTMLElement[]): TextRun {
    const owners: HTMLElement[] = [];
    const lines = paragraphs.flatMap(paragraph => {
        const own = [...readRenderedLines(Array.from(paragraph.childNodes)), BLANK_LINE];
        owners.push(...own.map(() => paragraph));
        return own;
    });
    return {
        lines,
        isInItem: paragraphs[0].closest('li, dd') !== null,
        createText: (start, end) => {
            const paragraph = owners[start].cloneNode(false) as HTMLElement;
            paragraph.append(...joinRenderedLines(lines.slice(start, end)));
            return [paragraph];
        },
        replace: content => {
            paragraphs[0].before(...content);
            paragraphs.forEach(paragraph => paragraph.remove());
        }
    };
}

/** Get the text of an item without paragraphs, which comes before any block in it. */
function createItemRun(item: HTMLElement): TextRun {
    const nodes = Array.from(item.childNodes);
    const firstBlock = nodes.find(node => isElement(node) && node.matches(BLOCKS)) ?? null;
    const text = nodes.slice(0, firstBlock ? nodes.indexOf(firstBlock) : nodes.length)
        .filter(node => !(isElement(node) && node.matches(LIST_INDICATORS)));
    const lines = readRenderedLines(text);
    return {
        lines,
        isInItem: true,
        createText: (start, end) => joinRenderedLines(lines.slice(start, end)),
        replace: content => {
            text.forEach(node => node.remove());
            content.forEach(node => item.insertBefore(node, firstBlock));
        }
    };
}

class RenderedListReader {
    private readonly texts: string[];
    /** The lists of each container by their first lines. */
    private readonly lists = new Map<PandocBlockContainer, Map<number, FoundList>>();

    constructor(private readonly run: TextRun, private readonly context: ReadingModeContext) {
        // No marker has an element in it, such as the one which marks an escaped character.
        this.texts = run.lines.map(({ nodes }) =>
            nodes.map(node => isText(node) ? node.data : OBJECT_REPLACEMENT).join(''));
        this.findLists();
    }

    /** Get the content of the run, or null if it has no lists. */
    createContent(): Node[] | null {
        const root = Array.from(this.lists.keys()).find(({ depth }) => depth === 0);
        return root ? this.createBlocks(root, (start, end) =>
            this.run.createText(root.lines[start].line, root.lines[end - 1].line + 1)) : null;
    }

    private findLists(): void {
        const { config, examples } = this.context;
        const { isInItem } = this.run;
        const lists = new ListFinder(config, false);
        const definitions = new DefinitionListFinder();
        const options = createBlockOptions(config);
        options.listsInterruptParagraphs ||= isInItem;
        walkPandocBlocks(createFragmentLines(this.texts), options, {
            onListItem: (container, start, end, content, continuesList) => {
                lists.addItem(container, start, end, content, continuesList);
                definitions.addItem(container, start, content);
            },
            onBlock: (container, start, end, kind) => {
                lists.addBlock(container, end, kind);
                definitions.addBlock(container, start, end, kind);
            }
        }, { inList: isInItem });
        lists.finish()
            .filter(({ list: { type, items } }) => type !== 'example' ||
                items.every(item => examples.isExample(this.readExample(item))))
            .forEach(({ container, list }) =>
                this.addList(container, list.items, () => this.createList(list)));
        if (config.enableDefinitionLists) {
            definitions.lists.forEach(({ container, items }) =>
                this.addList(container, items, () => this.createDefinitions(container, items)));
        }
    }

    private addList(
        container: PandocBlockContainer,
        items: readonly { start: number; end: number }[],
        create: () => HTMLElement
    ): void {
        const lists = this.lists.get(container) ?? new Map<number, FoundList>();
        this.lists.set(container, lists.set(items[0].start, { end: items[items.length - 1].end, create }));
    }

    private createList({ items, ...style }: SourceList): HTMLElement {
        const list = createExtendedList(style);
        items.forEach(item => {
            const { content, plainParagraphs } = item;
            const element = document.createElement('li');
            list.append(element);
            if (style.type === 'example') {
                numberExample(element, this.readExample(item), this.context);
            }
            const task = parseTaskCheckboxPrefix(' ', content.texts[0].trimStart());
            const shown = this.createItemContent(content, plainParagraphs);
            if (task) {
                const paragraph = shown.firstElementChild?.tagName === 'P' ? shown.firstElementChild : shown;
                removeStart(Array.from(paragraph.childNodes), task.contentOffset - 1);
            }
            appendExtendedListItemContent(
                element, { taskState: task?.taskState ?? null, taskCharacter: task?.sourceCharacter }, shown);
        });
        return list;
    }

    private createDefinitions(container: PandocBlockContainer, items: readonly DefinitionItem[]): HTMLElement {
        return createDefinitionListElement(
            items.map(({ start, definitions }) => ({ term: start, definitions })),
            (element, start) => element.append(...this.takeText(container, start, start + 1)),
            (element, { content, plainParagraphs }) =>
                element.append(this.createItemContent(content, plainParagraphs))
        );
    }

    private createItemContent(
        container: PandocBlockContainer,
        plainParagraphs: readonly boolean[]
    ): DocumentFragment {
        let paragraphs = 0;
        const content = document.createDocumentFragment();
        content.append(...this.createBlocks(container, (start, end) => {
            const text = this.takeText(container, start, end);
            if (plainParagraphs[paragraphs++] ?? true) {
                return text;
            }
            const paragraph = document.createElement('p');
            paragraph.append(...text);
            return [paragraph];
        }));
        return content;
    }

    /** Create the lists of a container, and what is between them. The end of a text is exclusive. */
    private createBlocks(
        container: PandocBlockContainer,
        createText: (start: number, end: number) => Node[]
    ): Node[] {
        const { texts } = container;
        const lists = this.lists.get(container);
        const content: Node[] = [];
        for (let index = 0; index < texts.length;) {
            const start = index;
            const list = lists?.get(start);
            if (list) {
                content.push(list.create());
                index = list.end + 1;
                continue;
            }
            while (!isBlankLine(texts[index]) && !lists?.has(index)) {
                index++;
            }
            if (index > start) {
                content.push(...createText(start, index));
            } else {
                index++;
            }
        }
        return content;
    }

    /** Take some lines out of their paragraph, without the markers of the items around them. */
    private takeText({ lines }: PandocBlockContainer, start: number, end: number): Node[] {
        return joinRenderedLines(lines.slice(start, end).map(({ line, offset }) => {
            const { [line]: shown } = this.run.lines;
            const text = this.texts[line];
            const rest = text.slice(getRawColumn(text, offset));
            removeStart(shown.nodes, text.length - rest.trimStart().length);
            return shown;
        }));
    }

    private readExample({ content, marker }: SourceListItem): ExampleItem {
        const { line, offset } = content.lines[0];
        const text = this.run.lines[line].text.slice(getRawColumn(this.texts[line], offset));
        return { label: marker.label ?? '', text: stripTaskCheckboxFromContent(text).trim() };
    }
}

/** Remove the first characters of a line, which are text. */
function removeStart(nodes: readonly Node[], length: number): void {
    let rest = length;
    for (const node of nodes) {
        if (rest === 0 || !isText(node)) {
            return;
        }
        const count = Math.min(rest, node.length);
        node.deleteData(0, count);
        rest -= count;
    }
}
