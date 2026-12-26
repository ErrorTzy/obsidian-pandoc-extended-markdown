import { renderExportTemplate } from '../templates/template';
import { namesOutputFile, splitOutputOption, splitProfileOutput } from './outputOption';
import { buildPandocProfileArgs } from './profileArgs';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';
import type { PandocPlatformInfo } from '../ports';

/**
 * The command which an export runs, as text to read or to copy into a terminal. `source` is the text
 * of the note, if the command is for a certain one.
 */
export function buildCommandLine(
    profile: ExportProfile,
    variables: ExportVariables,
    { os }: PandocPlatformInfo,
    source?: string
): string {
    if (profile.type === 'custom') return renderExportTemplate(profile.commandTemplate, variables);

    const isWindows = os === 'windows';
    return [isWindows ? 'pandoc.exe' : 'pandoc', ...buildVisibleArgs(profile, variables, source)]
        .map(isWindows ? quoteForWindows : quoteForPosix)
        .join(' ');
}

/** Leaves out the input file while its field is empty, and the output file while it has no name. */
function buildVisibleArgs(profile: PandocExportProfile, variables: ExportVariables, source?: string): string[] {
    const args = buildPandocProfileArgs({ profile, variables, source });
    const { outputPath } = splitProfileOutput(profile);
    const hasOutput = outputPath === undefined || namesOutputFile(outputPath);
    const visible = hasOutput ? args : splitOutputOption(args).otherArgs;
    return profile.inputPath === '' ? visible.slice(1) : visible;
}

function quoteForPosix(token: string): string {
    if (token && !/[\s"'\\$`&|;<>()[\]{}*?#~!]/.test(token)) return token;
    return `'${token.replace(/'/g, `'\\''`)}'`;
}

function quoteForWindows(token: string): string {
    if (token && !/[\s"&|<>^;]/.test(token)) return token;
    return `"${token.replace(/"/g, '\\"')}"`;
}
