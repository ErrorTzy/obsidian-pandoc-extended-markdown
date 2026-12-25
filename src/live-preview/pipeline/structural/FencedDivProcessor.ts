import type { Line } from '@codemirror/state';
import type { WidgetType } from '@codemirror/view';
import type { DocumentDiv } from '../../../shared/utils/documentDivs';
import type { ProcessingContext, StructuralResult } from '../types';

import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { FencedDivClosingWidget, FencedDivHeaderWidget } from '../../widgets';
import { BaseStructuralProcessor } from './BaseStructuralProcessor';
import { getFencedDivCssClasses } from './fencedDiv/parser';

/** The styles only tell this many nested divs apart. */
const MAX_DEPTH_CLASS = 6;

/** Frames the lines of fenced divs, whose content other processors render. */
export class FencedDivProcessor extends BaseStructuralProcessor {
    name = 'fenced-div';
    priority = 1;
    readonly decoratesTableLines = true;

    canProcess(line: Line, context: ProcessingContext): boolean {
        return getInnermostDiv(line, context) !== null;
    }

    process(line: Line, context: ProcessingContext): StructuralResult {
        const div = getInnermostDiv(line, context);
        if (!div) {
            return { decorations: [] };
        }
        if (div.startLine === line.number - 1) {
            const { blockTitleText } = div.reference;
            return this.processFence(line, context, div, 'cm-pem-fenced-div-open',
                new FencedDivHeaderWidget(div.attributes.id, blockTitleText, context.view, line.from));
        }
        if (isClosingFence(line.number, div)) {
            return this.processFence(line, context, div, 'cm-pem-fenced-div-close',
                new FencedDivClosingWidget(context.view, line.from));
        }
        const contentClass = isClosingFence(line.number + 1, div)
            ? 'cm-pem-fenced-div-content cm-pem-fenced-div-content-end'
            : 'cm-pem-fenced-div-content';
        return { decorations: [this.createFrame(line, div, contentClass)], skipFurtherProcessing: false };
    }

    private processFence(
        line: Line,
        context: ProcessingContext,
        div: DocumentDiv,
        fenceClass: string,
        widget: WidgetType
    ): StructuralResult {
        const { head } = context.view.state.selection.main;
        const isEdited = head >= line.from && head <= line.to;
        const marker = isEdited
            ? Decoration.mark({ class: 'cm-pem-fenced-div-marker-cursor' })
            : Decoration.replace({ widget, inclusive: false });
        return {
            decorations: [
                this.createFrame(line, div, fenceClass),
                { from: line.from, to: line.to, decoration: marker }
            ],
            skipFurtherProcessing: true
        };
    }

    private createFrame(
        line: Line,
        { attributes, depth }: DocumentDiv,
        lineClass: string
    ): StructuralResult['decorations'][number] {
        const classes = [
            CSS_CLASSES.FENCED_DIV_LINE,
            lineClass,
            ...depth > 0
                ? ['cm-pem-fenced-div-inner', `cm-pem-fenced-div-depth-${Math.min(depth + 1, MAX_DEPTH_CLASS)}`]
                : [],
            ...getFencedDivCssClasses(attributes.classes).map(name => `cm-pem-fenced-div-${name}`)
        ];
        return { from: line.from, to: line.from, decoration: Decoration.line({ class: classes.join(' ') }) };
    }
}

function getInnermostDiv(line: Line, { fencedDivs }: ProcessingContext): DocumentDiv | null {
    return fencedDivs.getInnermost(line.number - 1);
}

function isClosingFence(lineNumber: number, { endLine, isClosed }: DocumentDiv): boolean {
    return isClosed && endLine === lineNumber - 1;
}
