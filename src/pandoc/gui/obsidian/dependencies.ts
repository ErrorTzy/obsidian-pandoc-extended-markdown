import type {
    CitationLibrary,
    OdtPreviewAddonSettings,
    PandocDesktopPort,
    PandocSystemPort,
    PdfFontLibrary
} from '../../core';

/** What the UI needs of the computer. `createPandocDependencies` provides it. */
export interface ObsidianPandocGuiDependencies {
    system: PandocSystemPort;
    desktop: PandocDesktopPort;
    /** The installed fonts. */
    fontLibrary: PdfFontLibrary;
    /** Lists of sources, and citation styles. */
    citationLibrary: CitationLibrary;
    /** Variables for the process of Pandoc which only this platform needs, as templates. */
    platformEnvDefaults: Record<string, string>;
    /** The environment of Obsidian. */
    runtimeEnv: Record<string, string>;
    installOdtPreviewAddon(installDir: string): Promise<OdtPreviewAddonSettings>;
    removeOdtPreviewAddon(settings: OdtPreviewAddonSettings): Promise<OdtPreviewAddonSettings>;
}
