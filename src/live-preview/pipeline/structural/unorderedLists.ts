import type { LineDecorator } from '../types';

import { CSS_CLASSES } from '../../../core/constants';
import { getUnorderedMarkerClass } from '../../../shared/utils/unorderedListMarkers';
import { BulletWidget } from '../../widgets/listMarkerWidgets';
import { getListLineClasses } from '../listClasses';
import { decorateLine, isDecorated, replaceCheckbox, replaceMarker } from './listItem';

/** Tells the markers of unordered lists apart. Obsidian renders the lists which it knows. */
export const decorateUnorderedItem: LineDecorator = (line, { item }, { settings, view }) => {
    if (item?.kind !== 'bullet' || !isDecorated(item, settings)) {
        return [];
    }
    const { isNative, level, marker } = item;
    const classes = [getListLineClasses(level), CSS_CLASSES.UNORDERED_LIST_MARKER, getUnorderedMarkerClass(marker)];
    return [
        decorateLine(line, classes.join(' ')),
        ...isNative ? [] : [
            ...replaceMarker(line, item, new BulletWidget(marker), view),
            ...replaceCheckbox(line, item, view)
        ]
    ];
};

const NATIVE_ITEM = /^\s*(?:[-+*]|\d+[.)])\s/;

/** Obsidian shows these lines as list items, although they are text for Pandoc. */
export const decorateLiteralMarker: LineDecorator = (line, { inlines, item }) =>
    inlines && !item && NATIVE_ITEM.test(line.text)
        ? [decorateLine(line, CSS_CLASSES.PANDOC_INVALID_NATIVE_LIST)]
        : [];
