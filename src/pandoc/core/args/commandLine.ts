import { renderExportTemplate } from '../templates/template';
import { namesOutputFile, splitOutputOption, splitProfileOutput } from './outputOption';
import { buildPandocProfileArgs } from './profileArgs';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';
import type { PandocPlatformInfo } from '../ports';

/** What no shell of Windows reads as more than text, so that it needs no quotes. */
const WINDOWS_PLAIN_TOKEN = /^[\p{L}\p{N}_.:\\/=+-]+$/u;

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

/**
 * For the Command Prompt, and for how the programs of Windows split their command line: `\"` is a quote
 * for them, and backslashes before a quote count double. The Command Prompt does not know `\"`, so that
 * the quotes would end there for it, and `&` after it would start a command. In quotes, it also puts
 * the value of a variable in the place of `%name%`. Such a token is written without quotes for the
 * Command Prompt, with `^` before all which has a meaning there. A batch file reads `%` in another way.
 */
function quoteForWindows(token: string): string {
    if (WINDOWS_PLAIN_TOKEN.test(token)) return token;
    const quoted = `"${token.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
    return /["%]/.test(token) ? quoted.replace(/[()%!^"<>&|]/g, '^$&') : quoted;
}
