import type { OdtPreviewAddonSettings, PandocDesktopPort, PandocSystemPort } from '../../core';

/** What the UI needs of the computer. `createPandocDependencies` provides it. */
export interface ObsidianPandocGuiDependencies {
    system: PandocSystemPort;
    desktop: PandocDesktopPort;
    /** Variables for the process of Pandoc which only this platform needs, as templates. */
    platformEnvDefaults: Record<string, string>;
    /** The environment of Obsidian. */
    runtimeEnv: Record<string, string>;
    installOdtPreviewAddon(installDir: string): Promise<OdtPreviewAddonSettings>;
    removeOdtPreviewAddon(settings: OdtPreviewAddonSettings): Promise<OdtPreviewAddonSettings>;
}
