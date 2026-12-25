import type { WidgetType } from '@codemirror/view';
import type { LineItem } from '../../document/documentLines';
import type { DecorationContext, LineDecorator } from '../types';

import { CSS_CLASSES } from '../../../core/constants';
import { DuplicateLabelWidget, ListMarkerWidget } from '../../widgets/listMarkerWidgets';
import { getListLineClasses, getListTextClass } from '../listClasses';
import { decorateLine, getOrderedItemKind, isDecorated, markText, replaceCheckbox, replaceMarker } from './listItem';

/** Renders the items of ordered lists which Obsidian does not know. */
export const decorateOrderedItem: LineDecorator = (line, { item }, context) => {
    const { settings, view } = context;
    if (item?.kind !== 'ordered' || !isDecorated(item, settings)) {
        return [];
    }
    const { checkbox, contentStart, level } = item;
    return [
        decorateLine(
            line,
            [getListLineClasses(level), CSS_CLASSES.PANDOC_LIST_LINE, ...checkbox ? [CSS_CLASSES.TASK_LINE] : []].join(' '),
            checkbox ? { 'data-task': checkbox.character } : undefined
        ),
        ...replaceMarker(line, item, createMarkerWidget(line.number - 1, item, context), view),
        ...replaceCheckbox(line, item, view),
        ...markText(line, contentStart, getListTextClass(level))
    ];
};

function createMarkerWidget(
    lineIndex: number,
    item: LineItem,
    { scan: { examples, hashMarkers } }: DecorationContext
): WidgetType {
    const { level, marker } = item;
    switch (getOrderedItemKind(item)) {
        case 'hash':
            return new ListMarkerWidget(hashMarkers.get(lineIndex) ?? marker, level);
        case 'example': {
            const example = examples.getAt(lineIndex);
            if (!example) {
                return new ListMarkerWidget(marker, level);
            }
            const first = example.isDuplicate ? examples.getLabeled(example.label) : null;
            return first
                ? new DuplicateLabelWidget(marker, first.line + 1, first.content)
                : new ListMarkerWidget(marker.replace(/@[^.)]*/, String(example.number)), level, example.label);
        }
        default:
            return new ListMarkerWidget(marker, level);
    }
}
