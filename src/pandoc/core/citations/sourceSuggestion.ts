import type { CitationLibrary } from './citationLibrary';

/** To find a suggestion, more files than these are not looked at. */
const MAX_SEARCHED_FILES = 40;
/** Bigger files are not read, as reading them makes the window wait. Lists of 20,000 sources have 30 MB. */
const MAX_SEARCHED_BYTES = 50 * 1024 * 1024;

/**
 * Finds the file of the vault which has most of the sources of a note. A dialog asks after every
 * change of an option, so an answer is kept while the note cites the same and the vault has the same
 * files. A file which changes meanwhile is seen by the next dialog.
 */
export class SourceSuggestions {
    private readonly known = new Map<string, Promise<string | undefined>>();

    constructor(
        private readonly library: Pick<CitationLibrary, 'readSources'>,
        /** Files of the vault which can have sources. */
        private readonly listVaultSources: () => string[]
    ) {}

    find(keys: string[]): Promise<string | undefined> {
        const paths = this.listVaultSources().slice(0, MAX_SEARCHED_FILES);
        const id = JSON.stringify([keys, paths]);
        const known = this.known.get(id) ?? this.search(keys, paths);
        this.known.set(id, known);
        return known;
    }

    private async search(keys: string[], paths: string[]): Promise<string | undefined> {
        let best: { path?: string; count: number } = { count: 0 };
        for (const path of paths) {
            const content = await this.library.readSources(path, MAX_SEARCHED_BYTES);
            if (content.state !== 'read') continue;
            const count = keys.filter(key => content.bibliography.has(key)).length;
            if (count > best.count) best = { path, count };
        }
        return best.path;
    }
}
