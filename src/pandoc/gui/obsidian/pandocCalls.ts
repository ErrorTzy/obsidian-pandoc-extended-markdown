import { buildPandocEnv, findPandocVersion, loadPandocOptionCatalog } from '../../core';
import { createCatalogCache } from './workspace/catalogCache';
import { getPluginVariables } from './workspace/exportVariables';
import type { ExportVariables, PandocCallOptions, PandocOptionCatalog } from '../../core';
import type { ObsidianPandocGuiDependencies } from './dependencies';
import type { PandocExportPlugin } from './exportPlugin';

/** The environment of every Pandoc process. `variables` can be used in the values of the settings. */
export function getPandocEnv(
    plugin: PandocExportPlugin,
    { platformEnvDefaults, runtimeEnv, system }: ObsidianPandocGuiDependencies,
    variables: Partial<ExportVariables> = getPluginVariables(plugin)
): Record<string, string> {
    const { env: userEnv } = plugin.settings.pandocExport;
    const env = buildPandocEnv(userEnv, variables, platformEnvDefaults, runtimeEnv, system.platform());
    // Windows has its own spelling. The folder of LaTeX may be added later, so that the rest has to be known.
    const path = env.PATH ?? env.Path ?? runtimeEnv.PATH ?? runtimeEnv.Path;

    return path === undefined ? env : { ...env, PATH: path };
}

/** For the calls of Pandoc which only ask it something. */
export function getPandocCallOptions(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): PandocCallOptions {
    return {
        pandocPath: plugin.settings.pandocExport.pandocPath,
        env: getPandocEnv(plugin, dependencies)
    };
}

/** The options of the installed Pandoc and its version such as `3.14`, for which it is asked once. */
export async function loadPandocCatalog(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): Promise<{ catalog: PandocOptionCatalog; pandocVersion?: string }> {
    const { system } = dependencies;
    const options = getPandocCallOptions(plugin, dependencies);
    const version = findPandocVersion(system, options);
    const catalog = await loadPandocOptionCatalog(system, options, createCatalogCache(plugin), version);

    return { catalog, pandocVersion: await version };
}
