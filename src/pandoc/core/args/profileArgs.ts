import {
    ExportProfile,
    ExportVariables,
    PandocExportProfile
} from '../export/types';
import {
    renderExportTemplate,
    renderExportTemplates
} from '../templates/template';
import { toAbsolutePath } from '../utils/pathUtils';
import { inferOutputExtension } from '../export/outputExtension';
import { resolveBundledSyntax } from './bundledSyntax';
import { splitOutputOption } from './outputOption';

export interface BuildProfileArgsRequest {
    profile: PandocExportProfile;
    variables: ExportVariables;
    /** The file to write instead of the one which the profile names. */
    outputPath?: string;
}

/** The output path of a profile as a template. */
export function outputPathTemplate(profile: ExportProfile): string {
    if (profile.type === 'custom') return '${outputPath}';

    return splitOutputOption(profile.extraArgs ?? []).outputPath ??
        profile.outputPath ??
        '${outputPath}';
}

/**
 * The file which a profile writes, unlike `variables.outputPath`, which is the file
 * the user asked for and from which the profile may derive another one.
 */
export function resolveProfileOutputPath(
    profile: ExportProfile,
    variables: ExportVariables
): string {
    const outputPath = renderExportTemplate(
        outputPathTemplate(profile),
        profile.type === 'pandoc' ? variablesForProfile(profile, variables) : variables
    );
    // Pandoc runs in the folder of the note.
    return toAbsolutePath(outputPath, variables.currentDir);
}

export function buildPandocProfileArgs(request: BuildProfileArgsRequest): string[] {
    const { profile } = request;
    const effectiveVariables = variablesForProfile(profile, request.variables);
    const to = renderExportTemplate(profile.to, effectiveVariables);
    const from = renderExportTemplate(profile.from ?? effectiveVariables.fromFormat, effectiveVariables);
    const extraArgs = renderExportTemplates(
        splitOutputOption(profile.extraArgs ?? []).otherArgs,
        effectiveVariables
    );
    const { reader, filters, extraArgs: resolvedExtraArgs } = resolveBundledSyntax(
        from, renderExportTemplates(profile.luaFilters, effectiveVariables), extraArgs, effectiveVariables
    );
    const args = [
        renderExportTemplate(profile.inputPath ?? '${currentPath}', effectiveVariables),
        '-f',
        reader,
        '-t',
        to
    ];

    if (reader !== from) args.push('--preserve-tabs');

    args.push('-o', request.outputPath ?? resolveProfileOutputPath(profile, request.variables));

    if (profile.standalone) {
        args.push('--standalone');
    }

    appendRepeatedArgs(args, '--resource-path', profile.resourcePaths, effectiveVariables);
    for (const filter of filters) {
        if (filter.length > 0) args.push('--lua-filter', filter);
    }
    appendMetadataArgs(args, profile.metadata, effectiveVariables);

    return [...args, ...resolvedExtraArgs];
}

function variablesForProfile(
    profile: PandocExportProfile,
    variables: ExportVariables
): ExportVariables {
    const to = renderExportTemplate(profile.to, variables);
    return {
        ...variables,
        outputExtension: inferOutputExtension(to, variables.outputExtension)
    };
}

function appendRepeatedArgs(
    args: string[],
    option: string,
    values: string[] | undefined,
    variables: ExportVariables
): void {
    for (const value of renderExportTemplates(values, variables)) {
        if (value.length > 0) {
            args.push(option, value);
        }
    }
}

function appendMetadataArgs(
    args: string[],
    metadata: Record<string, string> | undefined,
    variables: ExportVariables
): void {
    for (const [key, value] of Object.entries(metadata ?? {})) {
        args.push('--metadata', `${key}=${renderExportTemplate(value, variables)}`);
    }
}
