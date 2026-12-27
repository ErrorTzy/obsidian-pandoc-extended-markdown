import {
    Menu,
    Notice,
    Platform,
    Plugin,
    TAbstractFile,
    TFile
} from 'obsidian';

import { COMMANDS } from '../../../../core/constants';
import { describeUnreadProfiles, runExportWithNotices, selectExportProfile } from '../../../core';
import { showActionNotice } from '../actionNotice';
import { PandocExportModal } from '../modals/PandocExportModal';
import { obsidianPandocNotices } from '../notices';
import { PandocExportManager } from '../PandocExportManager';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

const SWITCHED_OFF_NOTICE_DURATION_MS = 15_000;
const UNREAD_NOTICE_DURATION_MS = 30_000;

export type PandocCommandPlugin = Plugin & PandocExportPlugin;

/** `getDependencies` is only called for an export, so that the start of Obsidian does not wait for it. */
export function registerPandocExportCommands(
    plugin: PandocCommandPlugin,
    getDependencies: () => ObsidianPandocGuiDependencies
): void {
    if (!Platform.isDesktop) {
        return;
    }
    warnOfUnreadProfiles(plugin);

    const exportNote = (file: TFile) => new PandocExportModal(plugin, file, getDependencies()).open();
    const commands = [{
        id: COMMANDS.PANDOC_EXPORT,
        name: 'Export with pandoc',
        run: exportNote
    }, {
        id: COMMANDS.PANDOC_EXPORT_PREVIOUS,
        name: 'Export with previous pandoc settings',
        run: (file: TFile) => void exportWithPreviousSettings(plugin, file, getDependencies())
    }];

    for (const { id, name, run } of commands) {
        plugin.addCommand({
            id,
            name,
            checkCallback: checking => {
                const file = plugin.app.workspace.getActiveFile();
                if (!file || !isNote(file)) return false;
                if (!checking) runIfEnabled(plugin, () => run(file));
                return true;
            }
        });
    }

    plugin.registerEvent(plugin.app.workspace.on('file-menu', (menu: Menu, file: TAbstractFile) => {
        if (isNote(file) && plugin.settings.pandocExport.enabled) {
            menu.addItem(item => item
                .setTitle('Export with pandoc')
                .setIcon('document')
                .onClick(() => exportNote(file)));
        }
    }));
}

/** Else nobody would know why a preset which was written by hand is not there. */
function warnOfUnreadProfiles(plugin: PandocCommandPlugin): void {
    const problems = describeUnreadProfiles(plugin.settings.pandocExport);
    if (problems.length === 0 || !plugin.settings.pandocExport.enabled) return;
    const intro = problems.length === 1 ? 'A preset' : `${problems.length} presets`;
    new Notice(
        `Pandoc export: ${intro} in data.json could not be read. ${problems.join(' ')} ` +
        'It stays in the file under “unreadProfiles”, and is read again once it is right.',
        UNREAD_NOTICE_DURATION_MS
    );
}

/** Pandoc reads all files as Markdown, so that canvases, PDF files and images make no sense. */
function isNote(file: TAbstractFile): file is TFile {
    return file instanceof TFile && file.extension === 'md';
}

/** Otherwise offers to switch the export on. It needs no other setting, so that it can go on at once. */
function runIfEnabled(plugin: PandocCommandPlugin, run: () => void): void {
    const settings = plugin.settings.pandocExport;
    if (settings.enabled) {
        run();
        return;
    }

    showActionNotice('Pandoc export is switched off.', 'Switch on and export', () => {
        settings.enabled = true;
        void plugin.saveSettings();
        run();
    }, SWITCHED_OFF_NOTICE_DURATION_MS);
}

async function exportWithPreviousSettings(
    plugin: PandocCommandPlugin,
    file: TFile,
    dependencies: ObsidianPandocGuiDependencies
): Promise<void> {
    const settings = plugin.settings.pandocExport;
    const profile = selectExportProfile(settings);
    // The preset of the last export can have been deleted.
    if (!settings.lastOutputFolder || !profile || profile.id !== settings.lastExportProfileId) {
        new PandocExportModal(plugin, file, dependencies).open();
        return;
    }

    const request = { currentFile: file, profile, outputFolder: settings.lastOutputFolder };
    // No dialog is open which could show what goes wrong, so that all of it happens where the notices see it.
    await runExportWithNotices(obsidianPandocNotices, signal =>
        new PandocExportManager(plugin, dependencies).exportFile(request, signal));
}
