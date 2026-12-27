import { joinPath } from '../../../core';
import { getVaultDir } from './exportVariables';
import type { PandocSystemPort } from '../../../core';
import type { PandocExportPlugin } from '../exportPlugin';

/** Where versions up to 1.8 stored the WebODF which they downloaded, in the folder of the settings of the vault. */
const OLD_ADDON_FOLDER = 'pandoc-preview-addons';

/**
 * Removes the WebODF files which an older version of the plugin downloaded for the preview of ODT
 * files, once. The plugin no longer downloads or runs them.
 *
 * The folder is not taken from the stored settings, as only this one is known to belong to the plugin.
 */
export async function removeOldOdtAddon(
    plugin: PandocExportPlugin,
    system: Pick<PandocSystemPort, 'remove'>
): Promise<void> {
    const { preview } = plugin.settings.pandocExport;
    const vaultDir = getVaultDir(plugin.app);
    if (!preview.removeOdtAddonFiles || !vaultDir) return;

    // At once, so that a second call does not remove the folder again.
    delete preview.removeOdtAddonFiles;
    try {
        await system.remove(joinPath(vaultDir, plugin.app.vault.configDir, OLD_ADDON_FOLDER));
    } catch {
        // For the next time, for example if a program of the user has a file open.
        preview.removeOdtAddonFiles = true;
        return;
    }
    await plugin.saveSettings();
}
