import {
    Menu,
    Notice,
    Platform,
    Plugin,
    TAbstractFile,
    TFile
} from 'obsidian';

import { COMMANDS, MESSAGES } from '../../../../core/constants';
import { runExportWithNotices, selectExportProfile } from '../../../core';
import { PandocExportModal } from '../modals/PandocExportModal';
import { obsidianPandocNotices } from '../notices';
import { PandocExportManager } from '../PandocExportManager';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

export type PandocCommandPlugin = Plugin & PandocExportPlugin;

/** `getDependencies` is only called for an export, so that the start of Obsidian does not wait for it. */
export function registerPandocExportCommands(
    plugin: PandocCommandPlugin,
    getDependencies: () => ObsidianPandocGuiDependencies
): void {
    if (!Platform.isDesktop) {
        return;
    }

    plugin.addCommand({
        id: COMMANDS.PANDOC_EXPORT,
        name: 'Export with pandoc',
        callback: () => openExportModalForActiveFile(plugin, getDependencies)
    });

    plugin.addCommand({
        id: COMMANDS.PANDOC_EXPORT_PREVIOUS,
        name: 'Export with previous pandoc settings',
        callback: () => exportActiveFileWithPreviousSettings(plugin, getDependencies)
    });

    plugin.registerEvent(plugin.app.workspace.on('file-menu', (menu: Menu, file: TAbstractFile) => {
        if (file instanceof TFile && isPandocExportEnabled(plugin)) {
            menu.addItem(item => item
                .setTitle('Export with pandoc')
                .setIcon('document')
                .onClick(() => new PandocExportModal(plugin, file, getDependencies()).open()));
        }
    }));
}

function openExportModalForActiveFile(
    plugin: PandocCommandPlugin,
    getDependencies: () => ObsidianPandocGuiDependencies
): void {
    const file = getFileToExport(plugin);
    if (file) new PandocExportModal(plugin, file, getDependencies()).open();
}

async function exportActiveFileWithPreviousSettings(
    plugin: PandocCommandPlugin,
    getDependencies: () => ObsidianPandocGuiDependencies
): Promise<void> {
    const file = getFileToExport(plugin);
    if (!file) return;

    const settings = plugin.settings.pandocExport;
    const profile = selectExportProfile(settings);
    if (!settings.lastExportProfileId || !settings.lastOutputFolder || !profile) {
        new PandocExportModal(plugin, file, getDependencies()).open();
        return;
    }

    const request = { currentFile: file, profile, outputFolder: settings.lastOutputFolder };
    const manager = new PandocExportManager(plugin, getDependencies());
    await runExportWithNotices(obsidianPandocNotices, signal => manager.exportFile(request, signal));
}

/** The active file, or nothing after telling the user why there cannot be an export. */
function getFileToExport(plugin: PandocCommandPlugin): TFile | undefined {
    const file = plugin.app.workspace.getActiveFile();
    if (file && isPandocExportEnabled(plugin)) return file;

    new Notice(file ? 'Pandoc export is disabled.' : MESSAGES.NO_ACTIVE_FILE);
    return undefined;
}

function isPandocExportEnabled(plugin: PandocCommandPlugin): boolean {
    return plugin.settings.pandocExport.enabled;
}
