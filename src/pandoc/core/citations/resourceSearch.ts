import { renderExportTemplates } from '../templates/template';
import { extname, isAbsolutePath, joinPath, toAbsolutePath } from '../utils/pathUtils';
import type { ExportVariables, PandocExportProfile } from '../export/types';

export interface ResourceSearch {
    profile: PandocExportProfile;
    variables: ExportVariables;
    library: { exists(path: string): Promise<boolean> };
    pathDelimiter: string;
}

/** Finds a file which a note or a preset names like Pandoc, which also finds styles without `.csl`. */
export async function findResource(path: string, search: ResourceSearch): Promise<string | undefined> {
    const names = extname(path) ? [path] : [path, `${path}.csl`];
    const folders = isAbsolutePath(path) ? [''] : resourceFolders(search);
    for (const folder of folders) {
        for (const name of names) {
            const file = folder ? joinPath(folder, name) : name;
            if (await search.library.exists(file)) return file;
        }
    }
    return undefined;
}

/**
 * The folders in the order of Pandoc: those of the last option first, and at the end the folder of the
 * note, in which Pandoc runs.
 */
function resourceFolders({ profile, variables, pathDelimiter }: ResourceSearch): string[] {
    const args = profile.extraArgs ?? [];
    const options = [
        ...(profile.resourcePaths ?? []),
        ...args.flatMap((arg, index) =>
            arg === '--resource-path' ? args.slice(index + 1, index + 2) : /^--resource-path=(.+)$/.exec(arg)?.[1] ?? [])
    ];
    const folders = renderExportTemplates(options, variables).reverse()
        .flatMap(value => value.split(pathDelimiter))
        .map(folder => toAbsolutePath(folder || '.', variables.currentDir));
    return [...new Set([...folders, variables.currentDir])];
}
