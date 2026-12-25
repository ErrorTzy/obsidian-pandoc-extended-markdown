import type {
    App,
    PluginManifest
} from 'obsidian';
import { normalizePath } from 'obsidian';

import customLabelListFilter from '../../../../../lua_filter/CustomLabelList.lua';
import customLabelReader from '../../../../../lua_filter/CustomLabelReader.lua';
import customLabelSupport from '../../../../../lua_filter/CustomLabelSupport.lua';
import fencedDivExtendedSyntaxFilter from '../../../../../lua_filter/FencedDivExtendedSyntax.lua';

export interface ResourcePlugin {
    app: App;
    manifest: PluginManifest;
}

const LUA_FILTER_RESOURCES = [
    ['CustomLabelSupport.lua', customLabelSupport],
    ['CustomLabelReader.lua', customLabelReader],
    ['CustomLabelList.lua', customLabelListFilter],
    ['FencedDivExtendedSyntax.lua', fencedDivExtendedSyntaxFilter]
] as const;

export async function releaseBundledPandocLuaFilters(plugin: ResourcePlugin): Promise<void> {
    const filterDir = normalizePath(`${getVaultRelativePluginDir(plugin)}/lua_filter`);
    const adapter = plugin.app.vault.adapter;
    await ensureDirectory(plugin.app, filterDir);

    for (const [fileName, content] of LUA_FILTER_RESOURCES) {
        await adapter.write(normalizePath(`${filterDir}/${fileName}`), content);
    }
}

/** The vault adapter takes paths inside the vault, unlike Pandoc. */
export function getVaultRelativePluginDir(plugin: ResourcePlugin): string {
    return plugin.manifest.dir ?? `${plugin.app.vault.configDir}/plugins/${plugin.manifest.id}`;
}

async function ensureDirectory(app: App, path: string): Promise<void> {
    if (await app.vault.adapter.exists(path)) {
        return;
    }

    await app.vault.adapter.mkdir(path);
}
