import { splitOutputOption } from '../args/outputOption';
import { buildPandocProfileArgs, resolveProfileOutputPath } from '../args/profileArgs';
import { readCitationOptions } from '../citations/citationOptions';
import { getExportTemplateVariableNames, renderExportTemplate } from '../templates/template';
import { basename, isSamePath, joinPath, toAbsolutePath } from '../utils/pathUtils';
import { applyPlans } from './plans';
import type { CitationPlan } from '../citations/citationPlan';
import type { ExportPlans } from '../options/plannedValues';
import type { PandocPlatformInfo } from '../ports';
import type {
    CustomExportProfile,
    ExportProfile,
    ExportVariables,
    PandocCurrentFile,
    PandocExportProfile,
    PandocExportRequest
} from './types';

/** How many names there are for an output which would overwrite an input. */
const EXPORT_NAME_COUNT = 9;

const OUTPUT_NAME_VARIABLES = ['outputPath', 'outputFileName', 'outputFileFullName'];

/** What a command reads, and what it writes apart from its output. All paths are absolute. */
export interface CommandFiles {
    inputPaths: string[];
    logPaths: string[];
}

/** One way to name the output of an export. */
export interface OutputPlan<Context> extends CommandFiles {
    /** The file which the user asks for: the value of `${outputPath}` in templates. */
    requestedPath: string;
    /** The variables which follow from it. */
    context: Context;
    /** The file which the profile makes of it. */
    outputPath: string;
}

type ContextFactory<Context> = (requestedPath: string) => Context;

/**
 * The possible outputs of an export, with the best one first. The others are for outputs which would
 * overwrite the note, such as `note.md` next to it: they are called `note (export).md`. There are none
 * if the profile or the user names a certain file. `plans` is what the export adds to the profile, as
 * far as it is known: it reads the files of these options too. `keptFiles` are templates of files which
 * no export replaces although its command may not name them, such as the list of sources of the settings.
 */
export function* outputPlans<Context extends { variables: ExportVariables }>(
    { currentFile, profile, outputFolder, outputName }: PandocExportRequest,
    createContext: ContextFactory<Context>,
    platform: PandocPlatformInfo,
    plans: ExportPlans = {},
    keptFiles: string[] = []
): Generator<OutputPlan<Context>> {
    let bestPath: string | undefined;
    for (const name of outputName === undefined ? outputNames(currentFile) : [outputName]) {
        const requestedPath = joinPath(outputFolder, `${name}${profile.extension}`);
        const context = createContext(requestedPath);
        const outputPath = resolveProfileOutputPath(profile, context.variables);
        if (outputPath === bestPath) return;
        bestPath ??= outputPath;
        const files = readCommandFiles(profile, context.variables, platform, plans, keptFiles);
        yield { requestedPath, context, outputPath, ...files };
    }
}

/** The output to show in dialogs. An export also looks for links, which only the system knows. */
export function planOutput<Context extends { variables: ExportVariables }>(
    request: PandocExportRequest,
    createContext: ContextFactory<Context>,
    platform: PandocPlatformInfo,
    plans?: ExportPlans,
    keptFiles?: string[]
): OutputPlan<Context> {
    let best: OutputPlan<Context> | undefined;
    for (const plan of outputPlans(request, createContext, platform, plans, keptFiles)) {
        if (!findOverwrittenInput(plan, platform)) return plan;
        best ??= plan;
    }
    return best!;
}

/** The input which an export would overwrite, by the text of its path. */
export function findOverwrittenInput(
    { inputPaths, logPaths, outputPath }: CommandFiles & { outputPath: string },
    platform: PandocPlatformInfo
): string | undefined {
    return inputPaths.find(input =>
        [outputPath, ...logPaths].some(path => isSamePath(path, input, platform)));
}

export function overwritesInputMessage(inputPath: string): string {
    return `The export would replace “${basename(inputPath)}”, which it reads. ` +
        'Choose another name for the output file.';
}

function outputNames({ basename: name }: PandocCurrentFile): string[] {
    const original = name.replace(/ \(export(?: \d+)?\)$/, '');
    const exportNames = Array.from({ length: EXPORT_NAME_COUNT }, (_, index) =>
        `${original} (export${index > 0 ? ` ${index + 1}` : ''})`);

    return [name, ...exportNames.filter(exportName => exportName !== name)];
}

/** Takes every argument for a file. Those which are none have no path which an output could have. */
function readCommandFiles(
    profile: ExportProfile,
    variables: ExportVariables,
    platform: PandocPlatformInfo,
    plans: ExportPlans,
    keptFiles: string[]
): CommandFiles {
    // The name of the output, for example in the path of a folder for images, does not make it an input.
    const inputVariables = { ...variables };
    for (const name of OUTPUT_NAME_VARIABLES) Object.assign(inputVariables, { [name]: '' });
    const toPaths = (paths: string[]) => paths
        .filter(Boolean)
        .map(path => toAbsolutePath(path, variables.currentDir));
    const kept = toPaths(keptFiles.map(template => renderExportTemplate(template, inputVariables)));
    if (profile.type === 'custom') {
        const named = toPaths(readCustomArguments(profile, inputVariables));
        return { inputPaths: [variables.currentPath, ...named, ...kept], logPaths: [] };
    }

    const planned = applyPlans(profile, plans);
    const { values, logs, folders } = readInputArguments(splitOutputOption(
        buildPandocProfileArgs({ profile: planned, variables: inputVariables })).otherArgs);
    const searched = toPaths(folders.flatMap(folder => folder.split(pathDelimiter(platform))));
    const cited = readCitationFiles(planned, inputVariables, [variables.currentDir, ...searched], plans.citations);

    const inputPaths = [...new Set([variables.currentPath, ...toPaths([...values, ...cited]), ...kept])];
    return { inputPaths, logPaths: toPaths(logs) };
}

/**
 * The values in the arguments of Pandoc, also those of keys such as in `-M bibliography=refs.bib`.
 * `folders` are those of `--resource-path`, which an export cannot replace.
 */
function readInputArguments(args: string[]): { values: string[]; logs: string[]; folders: string[] } {
    const values: string[] = [];
    const logs: string[] = [];
    const folders: string[] = [];
    args.forEach((arg, index) => {
        const [, option, value] = /^(--[^=]+=|-[A-Za-z](?=.)|(?!-))(.*)$/.exec(arg) ?? [];
        if (value === undefined) return;
        if (option === '--resource-path=' || args[index - 1] === '--resource-path') folders.push(value);
        else if (option === '--log=' || args[index - 1] === '--log') logs.push(value);
        else values.push(value, value.replace(/^[^=:]*[=:]/, ''));
    });

    return { values, logs, folders };
}

/**
 * The files with the sources and the style of the citations. A note can name them in its properties
 * instead of the command, and Pandoc then looks for them in `folders`. The plan knows where they are.
 */
function readCitationFiles(
    profile: PandocExportProfile,
    variables: ExportVariables,
    folders: string[],
    plan?: CitationPlan
): string[] {
    const { bibliography, style } = readCitationOptions(profile, variables).note;
    const named = [...bibliography, style ?? ''].filter(Boolean);
    const found = plan ? [...plan.sources.map(({ path }) => path ?? ''), plan.style.path] : [];

    return [...named.flatMap(path => folders.map(folder => toAbsolutePath(path, folder))), ...found];
}

/** Stands between the folders in the value of `--resource-path`. */
function pathDelimiter({ os }: PandocPlatformInfo): string {
    return os === 'windows' ? ';' : ':';
}

/** A command which does not name its output can write anything, so that nothing is known about its files. */
function readCustomArguments({ commandTemplate }: CustomExportProfile, variables: ExportVariables): string[] {
    const namesOutput = getExportTemplateVariableNames(commandTemplate)
        .some(name => OUTPUT_NAME_VARIABLES.includes(name));
    if (!namesOutput) return [];

    const tokens = renderExportTemplate(commandTemplate, variables).match(/"[^"]*"|'[^']*'|[^\s"']+/g) ?? [];
    return tokens.map(token => token.replace(/^(["'])(.*)\1$/, '$2'));
}
