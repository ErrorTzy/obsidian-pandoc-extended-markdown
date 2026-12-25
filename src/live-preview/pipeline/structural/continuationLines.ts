import type { LineDecorator } from '../types';

import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { getListIndentColumns } from '../../../shared/utils/listContext';
import { ListContinuationIndentWidget } from '../../widgets/ListContinuationIndentWidget';
import { getListLineClasses, getListTextClass } from '../listClasses';
import { decorateLine, isDecorated, markText } from './listItem';

/** Lines with less indentation look like Pandoc's lazy continuation lines, and stay as they are. */
const MIN_INDENT_COLUMNS = 3;
const COLUMN_WIDTH_PX = 6;

/** Aligns the indented lines after the first one of an item with its text. */
export const decorateContinuationLine: LineDecorator = (line, { continuedItem }, { settings }) => {
    const indent = line.text.slice(0, line.text.search(/\S|$/));
    if (!continuedItem || continuedItem.kind === 'definition' || !isDecorated(continuedItem, settings) ||
        getListIndentColumns(indent) < MIN_INDENT_COLUMNS) {
        return [];
    }
    const { contentColumns, level } = continuedItem;
    const widget = new ListContinuationIndentWidget(contentColumns * COLUMN_WIDTH_PX, level);
    return [
        decorateLine(line, `${getListLineClasses(1)} ${CSS_CLASSES.LIST_LINE_NOBULLET}`),
        Decoration.replace({ widget, inclusive: false }).range(line.from, line.from + indent.length),
        ...markText(line, indent.length, getListTextClass(level))
    ];
};
