import { parseYaml } from 'obsidian';

import { getPandocPlatformEnvDefaults, getProcessEnv } from './os/common/environment';
import { CitationLibrary, PdfFontLibrary } from './core';
import { localFonts } from './gui/obsidian/workspace/localFonts';
import { DesktopPandocSystem } from './os/common/desktopSystem';
import { ElectronPandocDesktop } from './os/common/electronDesktop';
import type { ObsidianPandocGuiDependencies } from './gui/obsidian/dependencies';

export interface PandocDependencies extends ObsidianPandocGuiDependencies {
    /** Removes the files of the previews. The plugin calls it when it unloads. */
    dispose(): void;
}

/** Connects the UI with the operating system. The only place which knows both. */
export function createPandocDependencies(): PandocDependencies {
    const system = new DesktopPandocSystem();

    return {
        system,
        dispose: () => system.dispose(),
        desktop: new ElectronPandocDesktop(),
        fontLibrary: new PdfFontLibrary(system, localFonts),
        citationLibrary: new CitationLibrary(system, parseYaml),
        platformEnvDefaults: getPandocPlatformEnvDefaults(system.platform()),
        runtimeEnv: getProcessEnv()
    };
}
