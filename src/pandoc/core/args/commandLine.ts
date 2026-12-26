import { renderExportTemplate } from '../templates/template';
import { buildPandocProfileArgs } from './profileArgs';
import type { ExportProfile, ExportVariables } from '../export/types';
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
    return [isWindows ? 'pandoc.exe' : 'pandoc', ...buildPandocProfileArgs({ profile, variables, source })]
        .map(isWindows ? quoteForWindows : quoteForPosix)
        .join(' ');
}

function quoteForPosix(token: string): string {
    if (token && !/[\s"'\\$`&|;<>()[\]{}*?#~!]/.test(token)) return token;
    return `'${token.replace(/'/g, `'\\''`)}'`;
}

function quoteForWindows(token: string): string {
    if (token && !/[\s"&|<>^;]/.test(token)) return token;
    return `"${token.replace(/"/g, '\\"')}"`;
}
