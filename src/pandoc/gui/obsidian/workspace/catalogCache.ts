import { normalizePath } from 'obsidian';

import { getVaultRelativePluginDir } from './resources';
import type { PandocCatalogCachePort, PandocOptionCatalog } from '../../../core';
import type { ResourcePlugin } from './resources';

const CACHE_FILE = 'pandoc-options-cache.json';

interface CacheContent {
    key: string;
    catalog: PandocOptionCatalog;
}

/** Keeps the catalog of one version of Pandoc in a file in the folder of the plugin. */
export function createCatalogCache({ app, manifest }: ResourcePlugin): PandocCatalogCachePort {
    const { adapter } = app.vault;
    const path = normalizePath(`${getVaultRelativePluginDir({ app, manifest })}/${CACHE_FILE}`);
    // Another version of the plugin can read the answers of Pandoc differently.
    const getKey = (pandocVersion: string) => `plugin ${manifest.version}, pandoc ${pandocVersion}`;

    return {
        async read(pandocVersion) {
            try {
                const { key, catalog } = JSON.parse(await adapter.read(path)) as CacheContent;
                return key === getKey(pandocVersion) ? catalog : undefined;
            } catch {
                return undefined;
            }
        },
        async write(pandocVersion, catalog) {
            const content: CacheContent = { key: getKey(pandocVersion), catalog };
            try {
                await adapter.write(path, JSON.stringify(content));
            } catch (error) {
                console.warn('Could not keep the options of Pandoc for the next time.', error);
            }
        }
    };
}
