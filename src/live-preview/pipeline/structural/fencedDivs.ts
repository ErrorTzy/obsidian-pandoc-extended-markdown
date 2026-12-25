import type { WidgetType } from '@codemirror/view';
import type { DocumentDiv } from '../../../shared/utils/documentDivs';
import type { LineDecorator } from '../types';

import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { MAX_DEPTH_CLASS } from '../../../shared/rendering/fencedDivElement';
import { FencedDivClosingWidget, FencedDivHeaderWidget } from '../../widgets/fencedDivWidgets';
import { showsSource } from '../selection';
import { getFencedDivCssClasses } from './fencedDiv/parser';
import { decorateLine } from './listItem';

/** Frames the lines of fenced divs except for code, which has its own frame, and renders their fences. */
export const decorateFencedDiv: LineDecorator = (line, { isCode }, { scan: { fencedDivs }, view }) => {
    const div = fencedDivs.getInnermost(line.number - 1);
    if (!div || isCode) {
        return [];
    }
    const fence = getFence(div, line.number);
    if (!fence) {
        const isLast = getFence(div, line.number + 1) !== null;
        const contentClass = `cm-pem-fenced-div-content${isLast ? ' cm-pem-fenced-div-content-end' : ''}`;
        return [decorateLine(line, getFrameClasses(div, contentClass))];
    }
    const marker = showsSource(view, line.from, line.to)
        ? Decoration.mark({ class: 'cm-pem-fenced-div-marker-cursor' })
        : Decoration.replace({ widget: fence.widget, inclusive: false });
    return [
        decorateLine(line, getFrameClasses(div, fence.className)),
        marker.range(line.from, line.to)
    ];
};

/** Get what a line shows if it is a fence of the div. */
function getFence(
    { attributes, endLine, isClosed, reference, startLine }: DocumentDiv,
    lineNumber: number
): { className: string; widget: WidgetType } | null {
    if (startLine === lineNumber - 1) {
        return {
            className: 'cm-pem-fenced-div-open',
            widget: new FencedDivHeaderWidget(attributes.id, reference.blockTitleText)
        };
    }
    return isClosed && endLine === lineNumber - 1
        ? { className: 'cm-pem-fenced-div-close', widget: new FencedDivClosingWidget() }
        : null;
}

function getFrameClasses({ attributes, depth }: DocumentDiv, lineClass: string): string {
    return getFencedDivLineClasses(attributes.classes, depth + 1, lineClass).join(' ');
}

/** Get the classes of what a div frames. The depth of an outermost div is one. */
export function getFencedDivLineClasses(
    divClasses: string[],
    depth: number,
    lineClass: string
): string[] {
    return [
        CSS_CLASSES.FENCED_DIV_LINE,
        lineClass,
        ...depth > 1
            ? ['cm-pem-fenced-div-inner', `cm-pem-fenced-div-depth-${Math.min(depth, MAX_DEPTH_CLASS)}`]
            : [],
        ...getFencedDivCssClasses(divClasses).map(name => `cm-pem-fenced-div-${name}`)
    ];
}
