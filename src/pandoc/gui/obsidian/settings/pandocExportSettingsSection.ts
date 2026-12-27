import { Platform, Setting } from 'obsidian';

import { PandocExportAdvancedSettingsModal } from './PandocExportAdvancedSettingsModal';
import { addBrowseButton } from '../modals/PandocPathBrowse';
import { PresetEditorModal } from '../presetEditor/presetEditorModal';
import { renderCitationSettings } from './citationSettings';
import { renderPandocStatus } from './pandocStatus';
import type { PandocExportSettings } from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

export function renderPandocExportSettingsSection(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    new Setting(containerEl)
        .setName('Pandoc export (beta)')
        .setDesc(Platform.isDesktop ?
            'Exports notes to Word, PDF, and other files with Pandoc. Optional, and only on desktop.' :
            'Pandoc export is available on desktop only.')
        .setHeading();

    if (!Platform.isDesktop) {
        return;
    }

    const detailsEl = document.createElement('div');
    const renderDetails = (): void => {
        detailsEl.innerHTML = '';
        if (!plugin.settings.pandocExport.enabled) return;
        const check = renderPandocStatus(plugin, detailsEl, dependencies, renderDetails);
        renderPandocPathSetting(plugin, detailsEl, check);
        renderOutputFolderSettings(plugin, detailsEl, dependencies);
        renderOverwriteSetting(plugin, detailsEl);
        renderCitationSettings(plugin, detailsEl, dependencies);
        renderAdvancedSettings(plugin, detailsEl, dependencies);
        renderProfileSettings(plugin, detailsEl, dependencies);
    };

    renderEnablePandocExportSetting(plugin, containerEl, renderDetails);
    containerEl.appendChild(detailsEl);
    renderDetails();
}

function renderEnablePandocExportSetting(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    onToggle: () => void
): void {
    new Setting(containerEl)
        .setName('Enable Pandoc export')
        .addToggle(toggle => toggle
            .setValue(plugin.settings.pandocExport.enabled)
            .onChange(async value => {
                plugin.settings.pandocExport.enabled = value;
                onToggle();
                await plugin.saveSettings();
            }));
}

function renderPandocPathSetting(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    check: () => Promise<void>
): void {
    new Setting(containerEl)
        .setName('Pandoc path')
        .setDesc('Leave blank to find Pandoc automatically.')
        .addText(text => text
            .setPlaceholder('Pandoc')
            .setValue(plugin.settings.pandocExport.pandocPath)
            .onChange(async value => {
                plugin.settings.pandocExport.pandocPath = value;
                await plugin.saveSettings();
            }))
        .addButton(button => button
            .setButtonText('Check')
            .onClick(() => check()));
}

function renderOutputFolderSettings(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    const customOutputFolderContainer = document.createElement('div');
    const renderCustomOutputFolder = (): void => {
        customOutputFolderContainer.innerHTML = '';
        renderCustomOutputFolderSetting(
            plugin,
            customOutputFolderContainer,
            dependencies
        );
    };

    new Setting(containerEl)
        .setName('Default output folder')
        .addDropdown(dropdown => dropdown
            .addOptions({
                current: 'Folder of the note',
                last: 'Folder of the last export',
                vault: 'Vault',
                custom: 'Another folder'
            })
            .setValue(plugin.settings.pandocExport.defaultOutputFolderMode)
            .onChange(async value => {
                plugin.settings.pandocExport.defaultOutputFolderMode =
                    value as PandocExportSettings['defaultOutputFolderMode'];
                renderCustomOutputFolder();
                await plugin.saveSettings();
            }));

    containerEl.appendChild(customOutputFolderContainer);
    renderCustomOutputFolder();
}

function renderCustomOutputFolderSetting(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    const settings = plugin.settings.pandocExport;
    if (settings.defaultOutputFolderMode !== 'custom') return;

    new Setting(containerEl)
        .setName('Custom output folder')
        .addText(text => {
            text
                .setValue(settings.customOutputFolder)
                .onChange(async value => {
                    plugin.settings.pandocExport.customOutputFolder = value;
                    await plugin.saveSettings();
                });
            addBrowseButton(
                text.inputEl.parentElement ?? containerEl,
                'folder',
                text.inputEl,
                value => {
                    plugin.settings.pandocExport.customOutputFolder = value;
                    void plugin.saveSettings();
                },
                dependencies.desktop
            );
        });
}

function renderOverwriteSetting(plugin: PandocExportPlugin, containerEl: HTMLElement): void {
    new Setting(containerEl)
        .setName('Ask before replacing files')
        .setDesc('If a file with this name is already there, an export asks what to do.')
        .addToggle(toggle => toggle
            .setValue(plugin.settings.pandocExport.showOverwriteConfirmation)
            .onChange(async value => {
                plugin.settings.pandocExport.showOverwriteConfirmation = value;
                await plugin.saveSettings();
            }));
}

function renderAdvancedSettings(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    new Setting(containerEl)
        .setName('Advanced Pandoc settings')
        .setDesc('Environment variables for Pandoc, the delay of the preview, and whether presets can use the variables of your system.')
        .addButton(button => button
            .setButtonText('Open')
            .onClick(() => new PandocExportAdvancedSettingsModal(plugin, dependencies).open()));
}

function renderProfileSettings(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    new Setting(containerEl)
        .setName('Export presets')
        .setDesc('The options for each kind of file. The export dialog starts with them.')
        .addButton(button => button
            .setButtonText('Manage presets')
            .onClick(() => new PresetEditorModal(plugin, dependencies).open()));
}
