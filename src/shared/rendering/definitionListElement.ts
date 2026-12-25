import type { PandocDefinitionDescription, PandocDefinitionListItem } from '../utils/definitionListParser';

import { CSS_CLASSES } from '../../core/constants';

/** Create a definition list, whose terms and definitions others fill. */
export function createDefinitionListElement(
    items: readonly PandocDefinitionListItem[],
    fillTerm: (element: HTMLElement, term: string) => void,
    fillDefinition: (element: HTMLElement, definition: PandocDefinitionDescription) => void
): HTMLElement {
    const list = document.createElement('dl');
    list.className = CSS_CLASSES.DEFINITION_LIST;
    items.forEach(({ term, definitions }) => {
        const termElement = document.createElement('dt');
        termElement.className = CSS_CLASSES.DEFINITION_TERM;
        fillTerm(termElement, term);
        list.appendChild(termElement);
        definitions.forEach(definition => {
            const element = document.createElement('dd');
            element.className = `${CSS_CLASSES.DEFINITION_DESC} ${CSS_CLASSES.DEFINITION_DESC_ITEM}`;
            fillDefinition(element, definition);
            list.appendChild(element);
        });
    });
    return list;
}
