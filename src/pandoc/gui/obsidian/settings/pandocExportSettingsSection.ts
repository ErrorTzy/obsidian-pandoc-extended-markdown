import { Notice, Platform, Setting } from 'obsidian';

import { PandocExportAdvancedSettingsModal } from './PandocExportAdvancedSettingsModal';
import { PandocProfileEditorModal } from '../modals/PandocProfileEditorModal';
import { addBrowseButton } from '../modals/PandocPathBrowse';
import { findPandocVersion, joinPath } from '../../../core';
import { getPandocCallOptions } from '../pandocCalls';
import { getVaultDir } from '../workspace/exportVariables';
import { WEBODF_ADDON_VERSION } from '../workspace/odtPreviewAddon';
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

    renderEnablePandocExportSetting(plugin, containerEl);
    renderPandocPathSetting(plugin, containerEl, dependencies);
    renderOutputFolderSettings(plugin, containerEl, dependencies);
    renderOdtAddonSettings(plugin, containerEl, dependencies);
    renderAdvancedSettings(plugin, containerEl, dependencies);
    renderProfileSettings(plugin, containerEl, dependencies);
}

function renderEnablePandocExportSetting(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement
): void {
    new Setting(containerEl)
        .setName('Enable pandoc export')
        .addToggle(toggle => toggle
            .setValue(plugin.settings.pandocExport.enabled)
            .onChange(async value => {
                plugin.settings.pandocExport.enabled = value;
                await plugin.saveSettings();
            }));
}

function renderPandocPathSetting(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    new Setting(containerEl)
        .setName('Pandoc path')
        .setDesc('Leave blank to use pandoc from path.')
        .addText(text => text
            .setPlaceholder('Pandoc')
            .setValue(plugin.settings.pandocExport.pandocPath)
            .onChange(async value => {
                plugin.settings.pandocExport.pandocPath = value;
                await plugin.saveSettings();
            }))
        .addButton(button => button
            .setButtonText('Check')
            .onClick(async () => {
                const version = await findPandocVersion(
                    dependencies.system,
                    getPandocCallOptions(plugin, dependencies)
                );
                new Notice(version ? `Pandoc ${version} found` : 'Pandoc was not found');
            }));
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
            // eslint-disable-next-line obsidianmd/ui/sentence-case
            .setName('ODT preview support')
            .setDesc(odtAddonStatusText(addon))
            .addButton(button => button
                .setButtonText('Install')
                .setDisabled(addon.status === 'installed')
                .onClick(async () => {
                    if (settings.preview.odtAddon.status === 'installed') return;
                    if (!confirmOdtAddonInstall()) return;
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
                    // eslint-disable-next-line obsidianmd/ui/sentence-case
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

function confirmOdtAddonInstall(): boolean {
    // eslint-disable-next-line no-alert
    return window.confirm([
        `Install WebODF ${WEBODF_ADDON_VERSION} for enhanced ODT preview support?`,
        '',
        'WebODF is licensed under the AGPL. It is not bundled with this MIT-licensed plugin.',
        'The plugin will download the pinned archive, verify its SHA-256 checksum, and store it as add-on data.',
        'If you do not install it, ODT preview will continue to use the Pandoc fallback.'
    ].join('\n'));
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
        // eslint-disable-next-line obsidianmd/ui/sentence-case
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
        .setDesc('Edit the presets which the export dialog offers.')
        .addButton(button => button
            .setButtonText('Edit pandoc export')
            .onClick(() => new PandocProfileEditorModal(plugin, dependencies).open()));
}
