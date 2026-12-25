/** Helpers for specs with real CodeMirror editors, in a test environment without layout. */
import { defineLanguageFacet, Language } from '@codemirror/language';
import { ChangeSet, EditorState, Extension, Transaction } from '@codemirror/state';
import { DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { Input, NodeType, Parser, PartialParse, Tree } from '@lezer/common';

export interface FoundDecoration {
    from: number;
    to: number;
    spec: { class?: string; widget?: WidgetType; [name: string]: any };
}

export interface SyntaxNode {
    name: string;
    from: number;
    to: number;
}

/** Open a text with the cursor on an empty line below it, as syntax at the cursor shows its source. */
export function createRenderedView(
    text: string,
    { parent, extensions }: { parent?: HTMLElement; extensions?: Extension } = {}
): EditorView {
    const doc = `${text}\n`;
    return new EditorView({
        state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions }),
        parent
    });
}

export function listDecorations(decorations: DecorationSet): FoundDecoration[] {
    const found: FoundDecoration[] = [];
    for (const cursor = decorations.iter(); cursor.value; cursor.next()) {
        found.push({ from: cursor.from, to: cursor.to, spec: cursor.value.spec });
    }
    return found;
}

export function listWidgets(decorations: DecorationSet): WidgetType[] {
    return listDecorations(decorations).flatMap(({ spec }) => spec.widget ?? []);
}

export function listWidgetNames(decorations: DecorationSet): string[] {
    return listWidgets(decorations).map(widget => widget.constructor.name);
}

/** Set what an editor shows, which it cannot measure here. Text between the ranges is folded. */
export function setVisibleRanges(view: EditorView, ...ranges: Array<{ from: number; to: number }>): void {
    const viewport = { from: ranges[0].from, to: ranges[ranges.length - 1].to };
    Object.defineProperties(view, {
        viewport: { configurable: true, value: viewport },
        visibleRanges: { configurable: true, value: ranges }
    });
}

/** Give a document a syntax tree with nodes which are named like those of Obsidian. */
export function syntaxNodes(findNodes: (text: string) => SyntaxNode[]): Extension {
    class NodeParser extends Parser {
        createParse(input: Input): PartialParse {
            const nodes = findNodes(input.read(0, input.length)).sort((a, b) => a.from - b.from);
            const tree = new Tree(
                NodeType.define({ id: 0, name: 'Document', top: true }),
                nodes.map(({ name, from, to }) =>
                    new Tree(NodeType.define({ id: 1, name }), [], [], to - from)),
                nodes.map(({ from }) => from),
                input.length
            );
            return { parsedPos: input.length, stoppedAt: null, stopAt: () => {}, advance: () => tree };
        }
    }
    return new Language(defineLanguageFacet(), new NodeParser()).extension;
}

/** An editor for commands, which keeps its last transaction and whose `dispatch` is a spy. */
export interface CommandView extends EditorView {
    lastTransaction: Transaction | null;
}

export function createCommandView(doc: string, anchor: number, head = anchor): CommandView {
    const view = new EditorView({
        state: EditorState.create({ doc, selection: { anchor, head } }),
        dispatchTransactions: transactions => {
            view.lastTransaction = transactions[transactions.length - 1];
            view.update(transactions);
        }
    }) as CommandView;
    view.lastTransaction = null;
    jest.spyOn(view, 'dispatch');
    return view;
}

export function listChanges(changes: ChangeSet): Array<{ from: number; to: number; insert: string }> {
    const found: Array<{ from: number; to: number; insert: string }> = [];
    changes.iterChanges((from, to, _newFrom, _newTo, insert) => {
        found.push({ from, to, insert: insert.toString() });
    });
    return found;
}
