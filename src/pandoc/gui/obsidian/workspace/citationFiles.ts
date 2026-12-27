import { Notice } from 'obsidian';

import { joinPath, renderExportTemplate, SourceSuggestions, toCitationTemplate } from '../../../core';
import { getPandocCallOptions } from '../pandocCalls';
import { getFullPath, getPluginVariables } from './exportVariables';
import { releaseExportFiles } from './resources';
import type { CitationPlanContext, CitationSettings, SampleLanguage, StyleEntry, StyleSample } from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

/** Zotero and others write `.json` files, but most of them in a vault are something else. */
const VAULT_SOURCE_EXTENSIONS = ['bib', 'json'];
const SOURCE_FILES = { name: 'Lists of sources', extensions: ['bib', 'bibtex', 'biblatex', 'json', 'yaml', 'yml', 'ris'] };
const STYLE_FILES = { name: 'Citation styles', extensions: ['csl'] };

/** The styles and the lists of sources which the user has chosen. They are kept in the settings. */
export class CitationFiles {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;
    /** For the plans of one dialog, which is as long as this object lives. */
    private suggestions?: SourceSuggestions;

    /** The styles of the plugin are written into its folder once the export is used. Pandoc reads them there. */
    private readonly filesReady: Promise<void>;

    constructor(plugin: PandocExportPlugin, dependencies: ObsidianPandocGuiDependencies) {
        this.plugin = plugin;
        this.dependencies = dependencies;
        this.filesReady = releaseExportFiles(plugin).catch(error => {
            console.warn('Failed to write the files of the plugin for Pandoc.', error);
        });
    }

    get settings(): CitationSettings {
        return this.plugin.settings.pandocExport.citations;
    }

    planContext(): CitationPlanContext {
        const { citationLibrary: library, system } = this.dependencies;
        this.suggestions ??= new SourceSuggestions(library, () => this.listVaultSources());
        return {
            settings: this.settings,
            library,
            pathDelimiter: system.pathDelimiter(),
            suggestions: this.suggestions,
            filesReady: this.filesReady
        };
    }

    async change(settings: Partial<CitationSettings>): Promise<void> {
        const { pandocExport } = this.plugin.settings;
        pandocExport.citations = { ...pandocExport.citations, ...settings };
        await this.plugin.saveSettings();
    }

    describeStyle(value: string): Promise<StyleEntry> {
        return this.dependencies.citationLibrary.describeStyle(value, this.toPath(value));
    }

    listOwnStyles(): Promise<StyleEntry[]> {
        return Promise.all(this.settings.styleFiles.map(value => this.describeStyle(value)));
    }

    async sample(value: string, language: SampleLanguage): Promise<StyleSample | undefined> {
        await this.filesReady;
        const { pluginDir } = getPluginVariables(this.plugin);
        return this.dependencies.citationLibrary.sample(value, this.toPath(value), language, {
            ...getPandocCallOptions(this.plugin, this.dependencies),
            notePath: joinPath(pluginDir, 'csl', `sample-${language}.md`)
        });
    }

    /** Asks for the file of a style, which can replace one which is gone. Returns nothing if there is none. */
    async addStyle(replaced?: string): Promise<string | undefined> {
        const path = await this.dependencies.desktop.chooseFile(undefined, STYLE_FILES);
        if (!path) return undefined;
        const value = this.toTemplate(path);
        const { trouble } = await this.describeStyle(value);
        if (trouble) {
            new Notice(trouble);
            return undefined;
        }

        const { style, styleFiles } = this.settings;
        const others = styleFiles.map(file => file === replaced ? value : file);
        await this.change({
            style: replaced && style === replaced ? value : style,
            styleFiles: [...new Set([...others, value])]
        });
        return value;
    }

    /** The file itself stays. */
    async removeStyle(value: string): Promise<void> {
        const { style, styleFiles } = this.settings;
        await this.change({
            style: style === value ? '' : style,
            styleFiles: styleFiles.filter(file => file !== value)
        });
    }

    /** Asks for a file with sources. */
    async chooseSource(): Promise<string | undefined> {
        const path = await this.dependencies.desktop.chooseFile(getPluginVariables(this.plugin).vaultDir, SOURCE_FILES);
        return path && this.toTemplate(path);
    }

    toPath(template: string): string {
        return renderExportTemplate(template, getPluginVariables(this.plugin));
    }

    toTemplate(path: string): string {
        return toCitationTemplate(path, getPluginVariables(this.plugin));
    }

    private listVaultSources(): string[] {
        const { app } = this.plugin;
        return app.vault.getFiles()
            .filter(({ extension }) => VAULT_SOURCE_EXTENSIONS.includes(extension.toLowerCase()))
            .sort((a, b) => VAULT_SOURCE_EXTENSIONS.indexOf(a.extension) - VAULT_SOURCE_EXTENSIONS.indexOf(b.extension))
            .map(({ path }) => getFullPath(app, path));
    }
}
