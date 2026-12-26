import type { PandocExportProfile } from '../export/types';

export const DEFAULT_OUTPUT_TEMPLATE = '${outputDir}/${outputFileName}${outputExtension}';

/**
 * The default in presets which older versions have saved. It would name the note itself where
 * `outputFileName` differs from the name of the note, so that both mean the same.
 */
const OLD_DEFAULT_OUTPUT_TEMPLATE = '${outputDir}/${currentFileName}${outputExtension}';

/**
 * The output path which a profile names, if it does, and its extra arguments without it. An option in
 * the extra arguments wins, as they come last.
 */
export function splitProfileOutput(profile: PandocExportProfile): { outputPath?: string; extraArgs: string[] } {
    const { outputPath, otherArgs } = splitOutputOption(profile.extraArgs ?? []);
    const template = outputPath ?? profile.outputPath;

    return {
        outputPath: template === OLD_DEFAULT_OUTPUT_TEMPLATE ? DEFAULT_OUTPUT_TEMPLATE : template,
        extraArgs: otherArgs
    };
}

/** Whether the value of an output option has a file name, and not only a folder. */
export function namesOutputFile(value: string): boolean {
    return !/(?:^|[\\/])$/.test(value.trim());
}

/** Takes the output options out of `args`. Pandoc uses the last one if there are several. */
export function splitOutputOption(args: string[]): { outputPath?: string; otherArgs: string[] } {
    const otherArgs: string[] = [];
    let outputPath: string | undefined;

    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === '-o' || arg === '--output') {
            index += 1;
            outputPath = args[index];
        } else if (arg.startsWith('--output=')) {
            outputPath = arg.slice('--output='.length);
        } else if (/^-o./.test(arg)) {
            outputPath = arg.slice('-o'.length);
        } else {
            otherArgs.push(arg);
        }
    }

    return { outputPath, otherArgs };
}

/** Names the output once more after a defaults file, which could otherwise name another one. */
export function repeatOutputAfterDefaults(args: string[], outputPath: string): string[] {
    return args.some(arg => /^(?:-d|--defaults)/.test(arg)) ? [...args, '-o', outputPath] : args;
}
