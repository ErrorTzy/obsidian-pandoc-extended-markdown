import { outputPathTemplate, resolveProfileOutputPath } from '../args/profileArgs';
import { splitProfileOutput } from '../args/outputOption';
import { getExportTemplateVariableNames } from '../templates/template';
import { basename, dirname, extname, removeExtension } from '../utils/pathUtils';
import type { PandocPlatformInfo } from '../ports';
import type { ExportProfile, ExportVariables } from './types';

/** What the user has chosen for one export. The preset does not change. */
export interface SaveAsChoice {
    /** Without an extension. */
    name?: string;
    folder?: string;
}

/** The file of an export as people see it. For a TextBundle, this is the folder of the bundle. */
export interface SaveAsTarget {
    name: string;
    /** With its dot. */
    extension: string;
    folder: string;
}

const NAME_VARIABLES = ['outputPath', 'outputFileName', 'outputFileFullName'];
const NEVER_IN_NAMES = '/\\';
const NOT_IN_NAMES: Partial<Record<PandocPlatformInfo['os'], string>> = {
    windows: '/\\:*?"<>|',
    mac: '/\\:'
};
const FOLDER = '${outputDir}';

export function describeTarget(profile: ExportProfile, variables: ExportVariables): SaveAsTarget {
    const { inside } = splitOutputTemplate(outputPathTemplate(profile));
    const path = inside.reduce(dirname, resolveProfileOutputPath(profile, variables));

    return { name: removeExtension(basename(path)), extension: extname(path), folder: dirname(path) };
}

/**
 * Lets the output of a profile follow the choice of the user, also where the profile names a certain
 * file or folder. The name and the folder themselves come from the variables of the export.
 */
export function applySaveAs(profile: ExportProfile, { name, folder }: SaveAsChoice): ExportProfile {
    if (profile.type !== 'pandoc' || (name === undefined && folder === undefined)) return profile;
    const template = outputPathTemplate(profile);
    if (template === '${outputPath}') return profile;

    const parts = splitOutputTemplate(template);
    const file = name === undefined ? parts.file : followName(parts.file);
    const outputPath = (folder === undefined ? parts.folder : `${FOLDER}/`) +
        [file, ...parts.inside].filter(part => part !== '').join('/');
    return { ...profile, outputPath, extraArgs: splitProfileOutput(profile).extraArgs };
}

/** The name without the extension, which the user may have typed too, and without spaces around it. */
export function cleanFileName(text: string, extension: string): string {
    const name = text.trim();
    return extension && name.toLowerCase().endsWith(extension.toLowerCase()) ?
        name.slice(0, -extension.length).trim() :
        name;
}

/** Why there cannot be a file with this name, or nothing. */
export function describeNameProblem(name: string, { os }: PandocPlatformInfo): string | undefined {
    if (!name) return 'Type a name for the file.';
    const found = [...(NOT_IN_NAMES[os] ?? NEVER_IN_NAMES)].filter(character => name.includes(character));
    if (found.length > 0) return `The name of a file cannot contain ${found.join(' ')}`;
    return /^\.+$/.test(name) ? 'Type another name for the file.' : undefined;
}

/**
 * The part of a template which names the file, with what is before it, and what is inside of it.
 * The folder is the text as it is written, with its last separator: joined again from its parts,
 * `/exports` and `\\\\server\\share` would lose their root.
 */
function splitOutputTemplate(template: string): { folder: string; file: string; inside: string[] } {
    const parts = template.split(/[\\/]/);
    const named = parts.findIndex(part =>
        getExportTemplateVariableNames(part).some(name => NAME_VARIABLES.includes(name)));
    const index = named < 0 ? parts.length - 1 : named;
    const folderLength = parts.slice(0, index).reduce((length, part) => length + part.length + 1, 0);

    return {
        folder: template.slice(0, folderLength),
        file: parts[index],
        inside: parts.slice(index + 1)
    };
}

function followName(file: string): string {
    if (file.startsWith('${outputFileName}') || file === '${outputFileFullName}') return file;
    const isVariable = /\$\{output(?:FileFullName|Extension)\}$/.test(file);
    return `\${outputFileName}${isVariable ? '${outputExtension}' : extname(file)}`;
}
