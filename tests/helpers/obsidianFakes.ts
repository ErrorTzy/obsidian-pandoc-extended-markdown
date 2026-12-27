import { Plugin, TFile } from 'obsidian';
import type { App, PluginManifest } from 'obsidian';

/**
 * Jest runs the specs with the mock of Obsidian, and TypeScript checks them with the types of Obsidian.
 * These make what only the mock can make.
 */

/** The mock makes a file of its path. */
export function createFile(path: string): TFile {
    return new (TFile as unknown as new (path: string) => TFile)(path);
}

/** The class of Obsidian is abstract. */
export function createPlugin(app: App): Plugin {
    return new (Plugin as unknown as new (app: App, manifest: PluginManifest) => Plugin)(app, {} as PluginManifest);
}
