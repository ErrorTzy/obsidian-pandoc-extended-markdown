import { renderExportTemplate } from '../templates/template';
import { buildPandocProfileArgs } from './profileArgs';
import type { ExportProfile, ExportVariables } from '../export/types';
import type { PandocPlatformInfo } from '../ports';

/** The command which an export runs, as text to read or to copy into a terminal. */
export function buildCommandLine(
    profile: ExportProfile,
    variables: ExportVariables,
    { os }: PandocPlatformInfo
): string {
    if (profile.type === 'custom') return renderExportTemplate(profile.commandTemplate, variables);

    const isWindows = os === 'windows';
    return [isWindows ? 'pandoc.exe' : 'pandoc', ...buildPandocProfileArgs({ profile, variables })]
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
