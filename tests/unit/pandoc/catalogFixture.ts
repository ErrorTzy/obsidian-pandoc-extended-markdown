import { createBundledCatalog } from '../../../src/pandoc/core/catalog/bundledCatalog';
import type { PandocOptionCatalog } from '../../../src/pandoc/core/types';

export const BUNDLED_CATALOG = createBundledCatalog();

export const FORMAT_EXTENSION_CATALOG: PandocOptionCatalog = {
    ...BUNDLED_CATALOG,
    extensionDescriptions: {
        ...BUNDLED_CATALOG.extensionDescriptions,
        wikilinks_title_after_pipe: 'Supports URL-first wikilinks.',
        wikilinks_title_before_pipe: 'Supports title-first wikilinks.'
    },
    formatExtensions: {
        markdown: [
            { name: 'fenced_divs', defaultEnabled: true },
            { name: 'footnotes', defaultEnabled: true },
            { name: 'wikilinks_title_after_pipe', defaultEnabled: false },
            { name: 'wikilinks_title_before_pipe', defaultEnabled: false }
        ],
        commonmark_x: [
            { name: 'attributes', defaultEnabled: true },
            { name: 'fenced_divs', defaultEnabled: true },
            { name: 'wikilinks_title_after_pipe', defaultEnabled: false }
        ]
    }
};
