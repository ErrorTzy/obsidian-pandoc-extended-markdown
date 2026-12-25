import type { SyntaxFeatureSettingKey } from './settingsTypes';

export type PanelId = 'custom-labels' | 'example-lists' | 'definition-lists' | 'fenced-divs' | 'footnotes';

/** A panel of the sidebar, whose items a module in `src/views/panels/modules` describes. */
export interface PanelInfo {
    id: PanelId;
    displayName: string;
    /** The text of its tab. */
    marker: string;
    /** The class of that text, for themes. */
    className: string;
    /** The syntax which it lists. There is no panel while that is turned off. */
    feature?: SyntaxFeatureSettingKey;
}

/** All panels in their default order. */
export const PANELS: readonly PanelInfo[] = [
    {
        id: 'custom-labels',
        displayName: 'Custom Labels',
        marker: '{::}',
        className: 'pem-icon-custom-label',
        feature: 'enableCustomLabelLists'
    },
    {
        id: 'example-lists',
        displayName: 'Example Lists',
        marker: '(@)',
        className: 'pem-icon-example-list',
        feature: 'enableExampleLists'
    },
    {
        id: 'definition-lists',
        displayName: 'Definition Lists',
        marker: 'DL:',
        className: 'pem-icon-definition-list',
        feature: 'enableDefinitionLists'
    },
    {
        id: 'fenced-divs',
        displayName: 'Fenced Divs',
        marker: ':::',
        className: 'pem-icon-fenced-div',
        feature: 'enableFencedDivs'
    },
    {
        id: 'footnotes',
        displayName: 'Footnotes',
        marker: '[^]',
        className: 'pem-icon-footnote'
    }
];

/** Get all panels in a saved order, which can lack new ones and have some which are gone. */
export function normalizePanelOrder(order: readonly string[] = []): PanelId[] {
    const ids = PANELS.map(({ id }) => id);
    const known = order.filter((id): id is PanelId => ids.includes(id as PanelId));
    return Array.from(new Set([...known, ...ids]));
}
