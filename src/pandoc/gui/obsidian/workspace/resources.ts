import type {
    App,
    PluginManifest
} from 'obsidian';
import { normalizePath, Platform } from 'obsidian';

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

type Resources = ReadonlyArray<readonly [fileName: string, content: string]>;

/** What was written since the plugin was loaded, by folder. Each start of Obsidian has another plugin object. */
const released = new WeakMap<ResourcePlugin, Map<string, Promise<void>>>();

/** They are also for Pandoc on the command line, so they are there whether the export is on or off. */
export function releaseBundledPandocLuaFilters(plugin: ResourcePlugin): Promise<void> {
    return releaseOnce(plugin, 'lua_filter', LUA_FILTER_RESOURCES);
}

/** Writes the citation styles for Pandoc. */
export function releaseBundledStyles(plugin: ResourcePlugin): Promise<void> {
    return releaseOnce(plugin, 'csl', STYLE_RESOURCES);
}

/** Writes what an export reads in the folder of the plugin. The first export waits for this. */
export async function releaseExportFiles(plugin: ResourcePlugin): Promise<void> {
    await Promise.all([releaseBundledPandocLuaFilters(plugin), releaseBundledStyles(plugin)]);
}

/**
 * Starts to write the files, without making the start of Obsidian wait for the disk. The styles are
 * only for the export, so they are written later if it is off: once it is used.
 */
export function releaseFilesAtStart(plugin: ResourcePlugin, isExportOn: boolean): void {
    if (!Platform.isDesktop) return;

    const release = isExportOn ? releaseExportFiles : releaseBundledPandocLuaFilters;
    release(plugin).catch(error => console.warn('Failed to write the files of the plugin for Pandoc.', error));
}

/** A failure is not kept, so that the next export tries again. */
function releaseOnce(plugin: ResourcePlugin, folder: string, resources: Resources): Promise<void> {
    const folders = released.get(plugin) ?? new Map<string, Promise<void>>();
    released.set(plugin, folders);

    const running = folders.get(folder) ?? writeChanged(plugin, folder, resources).catch(error => {
        folders.delete(folder);
        throw error;
    });
    folders.set(folder, running);
    return running;
}

/**
 * Writes only the files which are missing or have changed. Files which are written at every start
 * look new each time to tools which sync or back up the vault.
 */
async function writeChanged(plugin: ResourcePlugin, folder: string, resources: Resources): Promise<void> {
    const dir = normalizePath(`${getVaultRelativePluginDir(plugin)}/${folder}`);
    const { adapter } = plugin.app.vault;
    await ensureDirectory(plugin.app, dir);

    await Promise.all(resources.map(async ([fileName, content]) => {
        const path = normalizePath(`${dir}/${fileName}`);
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
