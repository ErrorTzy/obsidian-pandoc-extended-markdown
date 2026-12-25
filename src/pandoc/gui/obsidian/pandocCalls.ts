import { buildPandocEnv, loadPandocOptionCatalog } from '../../core';
import { createCatalogCache } from './workspace/catalogCache';
import { getPluginVariables } from './workspace/exportVariables';
import type { ExportVariables, PandocCallOptions, PandocOptionCatalog } from '../../core';
import type { ObsidianPandocGuiDependencies } from './dependencies';
import type { PandocExportPlugin } from './exportPlugin';

/** The environment of every Pandoc process. `variables` can be used in the values of the settings. */
export function getPandocEnv(
    plugin: PandocExportPlugin,
    { platformEnvDefaults, runtimeEnv }: ObsidianPandocGuiDependencies,
    variables: Partial<ExportVariables> = getPluginVariables(plugin)
): Record<string, string> {
    return buildPandocEnv(plugin.settings.pandocExport!.env, variables, platformEnvDefaults, runtimeEnv);
}

/** For the calls of Pandoc which only ask it something. */
export function getPandocCallOptions(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): PandocCallOptions {
    return {
        pandocPath: plugin.settings.pandocExport!.pandocPath,
        env: getPandocEnv(plugin, dependencies)
    };
}

export function loadPandocCatalog(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): Promise<PandocOptionCatalog> {
    return loadPandocOptionCatalog(
        dependencies.system,
        getPandocCallOptions(plugin, dependencies),
        createCatalogCache(plugin)
    );
}
