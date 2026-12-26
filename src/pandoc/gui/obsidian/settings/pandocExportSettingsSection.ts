import { Notice, Platform, Setting } from 'obsidian';

import { askToConfirm } from '../modals/confirmModal';
import { PandocExportAdvancedSettingsModal } from './PandocExportAdvancedSettingsModal';
import { addBrowseButton } from '../modals/PandocPathBrowse';
import { PresetEditorModal } from '../presetEditor/presetEditorModal';
import { renderCitationSettings } from './citationSettings';
import { renderPandocStatus } from './pandocStatus';
import { joinPath } from '../../../core';
import { getVaultDir } from '../workspace/exportVariables';
import { WEBODF_ADDON_VERSION } from '../workspace/odtPreviewAddon';
import type { App } from 'obsidian';
import type { OdtPreviewAddonSettings, PandocExportSettings } from '../../../core';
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
            'Optional desktop-only export backend using Pandoc.' :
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
        renderOdtAddonSettings(plugin, detailsEl, dependencies);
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
        .setName('Enable pandoc export')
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
        .setDesc('Leave blank to find pandoc automatically.')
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
                current: 'Current file folder',
                last: 'Last export folder',
                vault: 'Vault root',
                custom: 'Custom folder'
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

function renderOdtAddonSettings(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    const settings = plugin.settings.pandocExport;

    const wrapper = document.createElement('div');
    containerEl.appendChild(wrapper);

    const render = (): void => {
        wrapper.innerHTML = '';
        const addon = settings.preview.odtAddon;

        new Setting(wrapper)
            .setName('ODT preview support')
            .setDesc(odtAddonStatusText(addon))
            .addButton(button => button
                .setButtonText('Install')
                .setDisabled(addon.status === 'installed')
                .onClick(async () => {
                    if (settings.preview.odtAddon.status === 'installed') return;
                    if (!await confirmOdtAddonInstall(plugin.app)) return;
                    const result = await dependencies.installOdtPreviewAddon(getAddonInstallDir(plugin));
                    settings.preview.odtAddon = result;
                    await plugin.saveSettings();
                    render();
                    new Notice(result.status === 'installed' ?
                        'ODT preview support installed.' :
                        result.lastError ?? 'ODT preview support install failed.');
                }))
            .addButton(button => button
                .setButtonText('Remove')
                .setDisabled(addon.status !== 'installed')
                .onClick(async () => {
                    const currentAddon = settings.preview.odtAddon;
                    if (currentAddon.status !== 'installed') return;
                    settings.preview.odtAddon = await dependencies.removeOdtPreviewAddon(currentAddon);
                    await plugin.saveSettings();
                    render();
                    new Notice('ODT preview support removed.');
                }));
    };

    render();
}

function odtAddonStatusText(addon: OdtPreviewAddonSettings): string {
    if (addon.status === 'installed') {
        return `Installed${addon.version ? ` (${addon.version})` : ''}.`;
    }
    if (addon.status === 'failed') {
        return `Install failed${addon.lastError ? `: ${addon.lastError}` : '.'}`;
    }
    return 'Not installed. ODT preview falls back to Pandoc-generated HTML.';
}

function confirmOdtAddonInstall(app: App): Promise<boolean> {
    return askToConfirm(app, {
        title: `Install WebODF ${WEBODF_ADDON_VERSION} for enhanced ODT preview support?`,
        paragraphs: [
            'WebODF is licensed under the AGPL. It is not bundled with this MIT-licensed plugin.',
            'The plugin will download the pinned archive, verify its SHA-256 checksum, and store it as add-on data.',
            'If you do not install it, ODT preview will continue to use the Pandoc fallback.'
        ],
        confirmLabel: 'Install'
    });
}

function getAddonInstallDir(plugin: PandocExportPlugin): string {
    return joinPath(getVaultDir(plugin.app), plugin.app.vault.configDir, 'pandoc-preview-addons');
}

function renderAdvancedSettings(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    new Setting(containerEl)
        .setName('Advanced Pandoc settings')
        .setDesc('Edit process environment variables and template suggestion privacy options.')
        .addButton(button => button
            .setButtonText('Open advanced')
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
