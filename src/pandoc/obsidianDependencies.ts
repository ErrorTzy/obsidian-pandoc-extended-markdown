import { parseYaml } from 'obsidian';

import { getPandocPlatformEnvDefaults, getProcessEnv } from './os/common/environment';
import { CitationLibrary, PdfFontLibrary } from './core';
import { localFonts } from './gui/obsidian/workspace/localFonts';
import { DesktopPandocSystem } from './os/common/desktopSystem';
import { ElectronPandocDesktop } from './os/common/electronDesktop';
import type { ObsidianPandocGuiDependencies } from './gui/obsidian/dependencies';

/** Connects the UI with the operating system. The only place which knows both. */
export function createPandocDependencies(): ObsidianPandocGuiDependencies {
    const system = new DesktopPandocSystem();

    return {
        system,
        desktop: new ElectronPandocDesktop(),
        fontLibrary: new PdfFontLibrary(system, localFonts),
        citationLibrary: new CitationLibrary(system, parseYaml),
        platformEnvDefaults: getPandocPlatformEnvDefaults(system.platform()),
        runtimeEnv: getProcessEnv(),
        installOdtPreviewAddon: async installDir => {
            const { installOdtPreviewAddon } = await import('./gui/obsidian/workspace/odtPreviewAddon');
            return installOdtPreviewAddon({ installDir, files: system });
        },
        removeOdtPreviewAddon: async settings => {
            const { removeOdtPreviewAddon } = await import('./gui/obsidian/workspace/odtPreviewAddon');
            return removeOdtPreviewAddon(settings, system);
        }
    };
}
