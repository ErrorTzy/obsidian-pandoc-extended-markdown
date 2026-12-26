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
import { readerForFilters, resolveBundledSyntax } from './bundledSyntax';
import { repeatOutputAfterDefaults, splitProfileOutput } from './outputOption';

export interface BuildProfileArgsRequest {
    profile: PandocExportProfile;
    variables: ExportVariables;
    /** The file to write instead of the one which the profile names. */
    outputPath?: string;
    /** The text of the note, if it is known. */
    source?: string;
}

/** The output path of a profile as a template. */
export function outputPathTemplate(profile: ExportProfile): string {
    if (profile.type === 'custom') return '${outputPath}';

    return splitProfileOutput(profile).outputPath ?? '${outputPath}';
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
    const inputPath = renderExportTemplate(profile.inputPath ?? '${currentPath}', effectiveVariables);
    const extraArgs = renderExportTemplates(splitProfileOutput(profile).extraArgs, effectiveVariables);
    const ownFilters = renderExportTemplates(profile.luaFilters, effectiveVariables);
    const { reader, filters, extraArgs: resolvedExtraArgs } = profile.withoutPluginSyntax ? {
        reader: readerForFilters(from, ownFilters, effectiveVariables),
        filters: ownFilters,
        extraArgs
    } : resolveBundledSyntax(
        from,
        ownFilters,
        extraArgs,
        effectiveVariables,
        inputPath === effectiveVariables.currentPath ? request.source : undefined
    );
    const args = [
        inputPath,
        '-f',
        reader,
        '-t',
        to
    ];

    if (reader !== from) args.push('--preserve-tabs');

    const outputPath = request.outputPath ?? resolveProfileOutputPath(profile, request.variables);
    args.push('-o', outputPath);

    if (profile.standalone) {
        args.push('--standalone');
    }

    appendRepeatedArgs(args, '--resource-path', profile.resourcePaths, effectiveVariables);
    for (const filter of filters) {
        if (filter.length > 0) args.push('--lua-filter', filter);
    }
    appendMetadataArgs(args, profile.metadata, effectiveVariables);

    return repeatOutputAfterDefaults([...args, ...resolvedExtraArgs], outputPath);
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
