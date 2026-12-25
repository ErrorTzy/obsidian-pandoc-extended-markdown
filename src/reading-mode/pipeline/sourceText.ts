import { App, TFile } from 'obsidian';

/** Read the file of a note, or return undefined if there is none. */
export async function readNote({ vault }: App, path: string): Promise<string | undefined> {
    const file = vault.getAbstractFileByPath(path);
    try {
        return file instanceof TFile ? await vault.cachedRead(file) : undefined;
    } catch {
        return undefined;
    }
}
