import type { LineDecorator } from '../types';

import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { DefinitionBulletWidget } from '../../widgets/listMarkerWidgets';
import { getListLineClasses } from '../listClasses';
import { decorateLine, markText, replaceMarker } from './listItem';

/** Renders the terms and markers of definition lists, and styles all text in definitions. */
export const decorateDefinition: LineDecorator = (line, { inlines, isInDefinition, isTerm, item }, context) => {
    const { settings, view } = context;
    if (!isSyntaxFeatureEnabled(settings, 'enableDefinitionLists')) {
        return [];
    }
    const decorations = [];
    if (item?.kind === 'definition') {
        const { level, markerEnd, markerStart } = item;
        const marker = replaceMarker(line, item, new DefinitionBulletWidget(), view);
        const source = Decoration.mark({ class: CSS_CLASSES.DEFINITION_MARKER_CURSOR });
        decorations.push(
            decorateLine(line, `${getListLineClasses(level)} ${CSS_CLASSES.PANDOC_LIST_LINE}`),
            ...marker.length > 0 ? marker : [source.range(line.from + markerStart, line.from + markerEnd)]
        );
    }
    if (isInDefinition) {
        // Obsidian would show indented paragraphs as code.
        decorations.push(decorateLine(line, CSS_CLASSES.DEFINITION_PARAGRAPH));
    }
    if (isTerm && inlines) {
        decorations.push(
            decorateLine(line, CSS_CLASSES.DEFINITION_TERM_DECORATION),
            ...markText(line, inlines.start, `cm-strong ${CSS_CLASSES.DEFINITION_TERM_DECORATION}`)
        );
    }
    return decorations;
};
