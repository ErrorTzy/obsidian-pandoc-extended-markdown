import {
    Menu,
    Notice,
    Platform,
    Plugin,
    TAbstractFile,
    TFile
} from 'obsidian';

import { COMMANDS, MESSAGES } from '../../../../core/constants';
import { selectExportProfile } from '../../../core';
import {
    createPandocExportManager,
    createPandocExportRequestFromFile
} from '../export';
import type {
    ObsidianPandocGuiDependencies
} from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';
import { PandocExportModal } from '../modals/ExportModal';

export type PandocCommandPlugin = Plugin & PandocExportPlugin;

export function registerPandocExportCommands(
    plugin: PandocCommandPlugin,
    dependencies: ObsidianPandocGuiDependencies
): void {
    if (!Platform.isDesktop) {
        return;
    }

    plugin.addCommand({
        id: COMMANDS.PANDOC_EXPORT,
        name: 'Export with pandoc',
        callback: () => openExportModalForActiveFile(plugin, dependencies)
    });

    plugin.addCommand({
        id: COMMANDS.PANDOC_EXPORT_PREVIOUS,
        name: 'Export with previous pandoc settings',
        callback: () => exportActiveFileWithPreviousSettings(plugin, dependencies)
    });

    plugin.registerEvent(plugin.app.workspace.on('file-menu', (menu: Menu, file: TAbstractFile) => {
        if (file instanceof TFile && isPandocExportEnabled(plugin)) {
            menu.addItem(item => item
                .setTitle('Export with pandoc')
                .setIcon('document')
                .onClick(() => new PandocExportModal(plugin, file, dependencies).open()));
        }
    }));
}

function openExportModalForActiveFile(
    plugin: PandocCommandPlugin,
    dependencies: ObsidianPandocGuiDependencies
): void {
    const file = plugin.app.workspace.getActiveFile();
    if (!file) {
        new Notice(MESSAGES.NO_ACTIVE_FILE);
        return;
    }
    if (!isPandocExportEnabled(plugin)) {
        new Notice('Pandoc export is disabled.');
        return;
    }

    new PandocExportModal(plugin, file, dependencies).open();
}

async function exportActiveFileWithPreviousSettings(
    plugin: PandocCommandPlugin,
    dependencies: ObsidianPandocGuiDependencies
): Promise<void> {
    const file = plugin.app.workspace.getActiveFile();
    const settings = plugin.settings.pandocExport;
    if (!file) {
        new Notice(MESSAGES.NO_ACTIVE_FILE);
        return;
    }
    if (!isPandocExportEnabled(plugin)) {
        new Notice('Pandoc export is disabled.');
        return;
    }
    const profile = settings ? selectExportProfile(settings) : undefined;
    if (!settings?.lastExportProfileId || !settings.lastOutputFolder || !profile) {
        new PandocExportModal(plugin, file, dependencies).open();
        return;
    }

    const request = createPandocExportRequestFromFile(file, {
        profile,
        outputFolder: settings.lastOutputFolder
    });
    const result = await createPandocExportManager(plugin, dependencies).exportFile(request);

    new Notice(result.ok ? `Exported ${result.outputPath}` : result.error ?? 'Pandoc export failed.', 8000);
}

function isPandocExportEnabled(plugin: PandocCommandPlugin): boolean {
    return plugin.settings.pandocExport?.enabled === true;
}
