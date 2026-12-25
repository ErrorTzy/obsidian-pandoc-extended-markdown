import type { Line } from '@codemirror/state';
import type { ProcessingContext, StructuralResult } from '../types';

import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { ListPatterns } from '../../../shared/patterns';
import { getRawColumn } from '../../../shared/tables/documentTables';
import { getListIndentColumns } from '../../../shared/utils/listContext';
import { DefinitionBulletWidget } from '../../widgets';
import { BaseStructuralProcessor } from './BaseStructuralProcessor';

/** Renders the terms and markers of definition lists, and styles the other lines in definitions. */
export class DefinitionProcessor extends BaseStructuralProcessor {
    name = 'definition-list';
    priority = 2;

    canProcess({ number }: Line, { definitions }: ProcessingContext): boolean {
        return definitions.terms.has(number) || definitions.markers.has(number) || definitions.content.has(number);
    }

    process(line: Line, context: ProcessingContext): StructuralResult {
        const { content, markers } = context.definitions;
        const term = this.processTerm(line, context);
        const marker = markers.has(line.number) ? line.text.match(ListPatterns.DEFINITION_MARKER) : null;
        if (marker) {
            const { decorations, contentRegion } = this.processMarker(line, marker, context);
            return { decorations: [...decorations, ...term], contentRegion, skipFurtherProcessing: true };
        }
        // Obsidian would show indented paragraphs as code.
        const paragraph = content.has(line.number)
            ? [{
                from: line.from,
                to: line.from,
                decoration: Decoration.line({ class: CSS_CLASSES.DEFINITION_PARAGRAPH })
            }]
            : [];
        return { decorations: [...paragraph, ...term] };
    }

    private processTerm(line: Line, { definitions }: ProcessingContext): StructuralResult['decorations'] {
        const column = definitions.terms.get(line.number);
        if (column === undefined) {
            return [];
        }
        return [
            {
                from: line.from,
                to: line.from,
                decoration: Decoration.line({ class: CSS_CLASSES.DEFINITION_TERM_DECORATION })
            },
            {
                from: line.from + getRawColumn(line.text, column),
                to: line.to,
                decoration: Decoration.mark({ class: `cm-strong ${CSS_CLASSES.DEFINITION_TERM_DECORATION}` })
            }
        ];
    }

    private processMarker(
        line: Line,
        [source, indent]: RegExpMatchArray,
        context: ProcessingContext
    ): StructuralResult {
        const from = line.from + indent.length;
        const to = line.from + source.length;
        const level = Math.floor(getListIndentColumns(indent) / 4) + 1;
        const isSelected = context.view.state.selection.ranges.some(range => range.empty
            ? range.from >= from && range.from < to
            : range.from < to && range.to > from);
        const marker = isSelected
            ? Decoration.mark({ class: CSS_CLASSES.DEFINITION_MARKER_CURSOR })
            : Decoration.replace({ widget: new DefinitionBulletWidget(context.view, from), inclusive: false });
        return {
            decorations: [
                this.createLineDecoration(line, CSS_CLASSES.DEFINITION_PARAGRAPH, level),
                { from, to, decoration: marker }
            ],
            contentRegion: { from: to, to: line.to, type: 'definition-content', parentStructure: 'definition' }
        };
    }
}
