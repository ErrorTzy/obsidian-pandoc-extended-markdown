import type {
    App,
    PluginManifest
} from 'obsidian';
import { normalizePath } from 'obsidian';

import acs from '../../../../../csl/american-chemical-society.csl';
import ams from '../../../../../csl/american-mathematical-society-numeric.csl';
import ama from '../../../../../csl/american-medical-association.csl';
import apa from '../../../../../csl/apa.csl';
import chicagoNotes from '../../../../../csl/chicago-notes-bibliography.csl';
import gbt2015AuthorDate from '../../../../../csl/china-national-standard-gb-t-7714-2015-author-date.csl';
import gbt2015Numeric from '../../../../../csl/china-national-standard-gb-t-7714-2015-numeric.csl';
import gbt2025AuthorDate from '../../../../../csl/china-national-standard-gb-t-7714-2025-author-date.csl';
import gbt2025Numeric from '../../../../../csl/china-national-standard-gb-t-7714-2025-numeric.csl';
import harvard from '../../../../../csl/harvard-cite-them-right.csl';
import ieee from '../../../../../csl/ieee.csl';
import mla from '../../../../../csl/modern-language-association.csl';
import nature from '../../../../../csl/nature.csl';
import vancouver from '../../../../../csl/nlm-citation-sequence.csl';
import citationOutputFilter from '../../../../../lua_filter/CitationOutput.lua';
import customLabelListFilter from '../../../../../lua_filter/CustomLabelList.lua';
import customLabelReader from '../../../../../lua_filter/CustomLabelReader.lua';
import customLabelSupport from '../../../../../lua_filter/CustomLabelSupport.lua';
import fencedDivExtendedSyntaxFilter from '../../../../../lua_filter/FencedDivExtendedSyntax.lua';
import slideTablesFilter from '../../../../../lua_filter/SlideTables.lua';
import { SAMPLE_NOTES } from '../../../core';

export interface ResourcePlugin {
    app: App;
    manifest: PluginManifest;
}

const LUA_FILTER_RESOURCES = [
    ['CustomLabelSupport.lua', customLabelSupport],
    ['CustomLabelReader.lua', customLabelReader],
    ['CustomLabelList.lua', customLabelListFilter],
    ['FencedDivExtendedSyntax.lua', fencedDivExtendedSyntaxFilter],
    ['CitationOutput.lua', citationOutputFilter],
    ['SlideTables.lua', slideTablesFilter]
] as const;

/** The styles are works of the CSL project, see csl/README.md. */
const STYLE_RESOURCES = [
    ['american-chemical-society.csl', acs],
    ['american-mathematical-society-numeric.csl', ams],
    ['american-medical-association.csl', ama],
    ['apa.csl', apa],
    ['chicago-notes-bibliography.csl', chicagoNotes],
    ['china-national-standard-gb-t-7714-2015-author-date.csl', gbt2015AuthorDate],
    ['china-national-standard-gb-t-7714-2015-numeric.csl', gbt2015Numeric],
    ['china-national-standard-gb-t-7714-2025-author-date.csl', gbt2025AuthorDate],
    ['china-national-standard-gb-t-7714-2025-numeric.csl', gbt2025Numeric],
    ['harvard-cite-them-right.csl', harvard],
    ['ieee.csl', ieee],
    ['modern-language-association.csl', mla],
    ['nature.csl', nature],
    ['nlm-citation-sequence.csl', vancouver],
    ['sample-en.md', SAMPLE_NOTES.en],
    ['sample-zh.md', SAMPLE_NOTES.zh]
] as const;

export async function releaseBundledPandocLuaFilters(plugin: ResourcePlugin): Promise<void> {
    const filterDir = normalizePath(`${getVaultRelativePluginDir(plugin)}/lua_filter`);
    const adapter = plugin.app.vault.adapter;
    await ensureDirectory(plugin.app, filterDir);

    for (const [fileName, content] of LUA_FILTER_RESOURCES) {
        await adapter.write(normalizePath(`${filterDir}/${fileName}`), content);
    }
}

/** Writes the citation styles for Pandoc, but only those which are missing or have changed. */
export async function releaseBundledStyles(plugin: ResourcePlugin): Promise<void> {
    const styleDir = normalizePath(`${getVaultRelativePluginDir(plugin)}/csl`);
    const { adapter } = plugin.app.vault;
    await ensureDirectory(plugin.app, styleDir);

    await Promise.all(STYLE_RESOURCES.map(async ([fileName, content]) => {
        const path = normalizePath(`${styleDir}/${fileName}`);
        const current = await adapter.exists(path) ? await adapter.read(path) : undefined;
        if (current !== content) await adapter.write(path, content);
    }));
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
