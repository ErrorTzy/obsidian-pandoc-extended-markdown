import { buildPandocEnv, PandocCatalogService } from '../../core';
import { getPluginVariables } from './workspace/exportVariables';
import type { PandocCommandOptions, PandocOptionCatalog } from '../../core';
import type { ObsidianPandocGuiDependencies } from './dependencies';
import type { PandocExportPlugin } from './exportPlugin';

/** Path and environment for the calls of Pandoc which only ask it something. */
export function getPandocCallOptions(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): PandocCommandOptions {
    const settings = plugin.settings.pandocExport!;

    return {
        pandocPath: settings.pandocPath,
        env: buildPandocEnv(
            settings.env,
            getPluginVariables(plugin),
            dependencies.platformEnvDefaults,
            dependencies.runtimeEnv
        )
    };
}

export function loadPandocCatalog(
    plugin: PandocExportPlugin,
    dependencies: ObsidianPandocGuiDependencies
): Promise<PandocOptionCatalog> {
    return new PandocCatalogService({
        service: dependencies.catalogProcess,
        shellRunner: dependencies.catalogShellRunner
    }).loadCatalog(getPandocCallOptions(plugin, dependencies));
}
