import {
    EditorState,
    Extension,
    Prec,
    Range,
    StateField,
    Transaction
} from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap } from '@codemirror/view';
import { App, editorInfoField, editorLivePreviewField } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';
import type { RenderedTable } from './tableModel';

import { withErrorBoundary } from '../../shared/errorHandler';
import { parseTableDocument } from '../../shared/document/documentTables';
import { createBlockOptions } from '../../shared/blocks/blockOptions';
import { findOpenCodeFence } from '../../shared/blocks/fencedCode';
import { getCellEditorHost, getEditorView, isCellEditor } from './cellEditorHost';
import { isRenderedNatively } from './nativeTables';
import { tableCellController } from './tableCellController';
import { createSourceEditor, locateSelection } from './tableCellMapping';
import { cellEdit, renderedTables, showTableSource } from './tableModel';
import { tableBlockKeymap, tableCellKeymap, tableKeymap } from './tableNavigation';
import { TableRenderContextFactory } from './tableRenderContext';
import { DocumentRange, createSourceLineDecorations, literalTableSource } from './tableSource';
import { PandocTableWidget } from './tableWidget';

/** A table as it was parsed, independent of the selection. */
interface ParsedTable extends RenderedTable {
    widget: PandocTableWidget;
    /** Whether Obsidian's table editor could show the same table. */
    matchesNative: boolean;
}

interface TableState {
    livePreview: boolean;
    tables: ParsedTable[];
    /** Tables which show their source. */
    sourceRanges: DocumentRange[];
    decorations: DecorationSet;
}

/**
 * Tables replace whole lines, which CodeMirror only accepts from a state field, so they are
 * separate from the other decorations, which only exist for visible lines.
 */
export function pandocTableExtension(
    getSettings: () => PandocExtendedMarkdownSettings,
    getApp?: () => App | undefined
): Extension {
    // An error in a state field would make CodeMirror drop the edit.
    const parse = (state: EditorState): ParsedTable[] => withErrorBoundary(
        () => createParsedTables(state, getSettings(), getApp?.()), [], 'Read tables');
    const field = StateField.define<TableState>({
        create: state => createTableState(state, isLivePreview(state) ? parse(state) : []),
        update: (value, transaction) => updateTableState(value, transaction, parse),
        provide: self => [
            EditorView.decorations.from(self, value => value.decorations),
            renderedTables.from(self, value => value.tables)
        ]
    });
    // Obsidian replaces pipe tables too. The first of two equal ranges wins.
    return [
        Prec.highest(field),
        literalTableSource(state => state.field(field, false)?.sourceRanges ?? []),
        tableCellController,
        EditorView.updateListener.of(update =>
            update.view.plugin(tableCellController)?.receiveUpdate(update)),
        EditorState.transactionFilter.of(transaction => {
            const controller = getEditorView(transaction.startState)?.plugin(tableCellController);
            return controller?.redirect(transaction) ? [] : transaction;
        }),
        // Obsidian moves the cursor past block widgets at high precedence.
        Prec.highest(keymap.of([...tableKeymap, ...tableCellKeymap])),
        Prec.high(keymap.of(tableBlockKeymap))
    ];
}

/** The editor of a cell is in Live Preview too, but it cannot contain a table widget. */
function isLivePreview(state: EditorState): boolean {
    return state.field(editorLivePreviewField, false) === true && !isCellEditor(state);
}

function updateTableState(
    value: TableState,
    transaction: Transaction,
    parse: (state: EditorState) => ParsedTable[]
): TableState {
    const { state } = transaction;
    const livePreview = isLivePreview(state);
    const isParsed = !transaction.docChanged && !transaction.reconfigured &&
        livePreview === value.livePreview;
    if (isParsed && (value.tables.length === 0 ||
        (!transaction.selection && transaction.effects.length === 0))) {
        return value;
    }
    // An exception from the rule that a field only depends on its value and the transaction:
    // Obsidian closes cells while no transaction which would tell the field is possible.
    const controller = getEditorView(state)?.plugin(tableCellController);
    const parsedTables = isParsed ? value.tables : livePreview ? parse(state) : [];
    const tables = parsedTables.map((table): ParsedTable => {
        const isEditing = controller?.isEditing(table.from, transaction) ?? false;
        const isSource = !isEditing && shouldShowSource(value.tables, table, transaction);
        const isNative = table.matchesNative && !isEditing;
        return isSource === table.showsSource && isNative === table.isNative
            ? table
            : { ...table, showsSource: isSource, isNative };
    });
    const isUnchanged = isParsed && tables.every((table, index) => table === value.tables[index]);
    return isUnchanged && !hasActiveSourceLines(value, transaction)
        ? value
        : createTableState(state, tables, livePreview);
}

/** Whether a table shows its source, whose decorations depend on the line of the cursor. */
function hasActiveSourceLines(value: TableState, { state, startState }: Transaction): boolean {
    return value.sourceRanges.some(({ from, to }) => [startState, state].some(({ selection }) =>
        selection.ranges.some(range => range.from <= to && range.to >= from)));
}

function createTableState(
    state: EditorState,
    tables: ParsedTable[],
    livePreview = isLivePreview(state)
): TableState {
    const sourceRanges: DocumentRange[] = [];
    const decorations = tables
        .filter(table => !table.isNative)
        .flatMap((table): Range<Decoration>[] => {
            const { startLine, endLine, from, to, widget } = table;
            if (table.showsSource) {
                sourceRanges.push({ from, to });
                return createSourceLineDecorations(state, startLine, endLine);
            }
            return [
                Decoration.replace({ widget, block: true, inclusiveStart: true }).range(from, to)
            ];
        });
    return {
        livePreview,
        tables,
        sourceRanges,
        decorations: Decoration.set(decorations)
    };
}

/**
 * Decide whether a table shows its source. It stays rendered while the selection
 * is in it, as its cells can be edited in place, unless the source was asked for
 * or is being written.
 */
function shouldShowSource(
    previousTables: ParsedTable[],
    table: ParsedTable,
    transaction: Transaction
): boolean {
    const { state, changes } = transaction;
    const { from, to } = table;
    const touching = state.selection.ranges.filter(range => range.from <= to && range.to >= from);
    if (touching.length === 0 || transaction.annotation(cellEdit)) {
        return false;
    }
    if (!getCellEditorHost(state)) {
        return true;
    }
    if (transaction.effects.some(effect => effect.is(showTableSource) && effect.value === from)) {
        return true;
    }
    const isReverted = transaction.isUserEvent('undo') || transaction.isUserEvent('redo');
    const isPartlySelected = touching.some(range =>
        !range.empty && (range.from > from || range.to < to)) && !isCellSelected(state, table);
    const previous = previousTables.find(other => changes.mapPos(other.from, -1) === from);
    if (previous?.showsSource || (isPartlySelected && !isReverted)) {
        return true;
    }
    const isWritten = transaction.docChanged && !isReverted && !transaction.isUserEvent('set');
    return isWritten && previous?.sourceLines.join('\n') !== table.sourceLines.join('\n');
}

/** Whether the selection is in one cell, such as a search match, so that the cell can show it. */
function isCellSelected(state: EditorState, table: ParsedTable): boolean {
    const { main, ranges } = state.selection;
    const sourceEditor = ranges.length === 1 && main.from >= table.from && main.to <= table.to
        ? createSourceEditor(table)
        : null;
    return sourceEditor !== null && locateSelection(state, table, sourceEditor) !== null;
}

function createParsedTables(
    state: EditorState,
    settings: PandocExtendedMarkdownSettings,
    app: App | undefined
): ParsedTable[] {
    const lines = state.doc.toString().split('\n');
    const options = createBlockOptions(settings);
    const document = parseTableDocument(lines.slice(0, findOpenCodeFence(lines)), options);
    const contexts = new TableRenderContextFactory(
        state.doc,
        lines,
        document,
        options,
        settings,
        app,
        state.field(editorInfoField, false)?.file?.path ?? ''
    );
    return document.tables.map(located => {
        const { startLine, endLine } = located;
        const sourceLines = lines.slice(startLine, endLine + 1);
        const content = {
            located,
            sourceLines,
            context: contexts.create(located, sourceLines.join('\n')),
            startLine: startLine + 1
        };
        const matchesNative = isRenderedNatively(located, lines);
        return {
            ...content,
            endLine: endLine + 1,
            from: state.doc.line(startLine + 1).from,
            to: state.doc.line(endLine + 1).to,
            widget: new PandocTableWidget(content),
            showsSource: false,
            matchesNative,
            isNative: matchesNative
        };
    });
}
