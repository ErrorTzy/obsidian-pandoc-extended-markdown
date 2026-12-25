import type { PandocExportProfile } from '../export/types';

/**
 * The output path which a profile names, if it does, and its extra arguments without it. An option in
 * the extra arguments wins, as they come last.
 */
export function splitProfileOutput(profile: PandocExportProfile): { outputPath?: string; extraArgs: string[] } {
    const { outputPath, otherArgs } = splitOutputOption(profile.extraArgs ?? []);
    return { outputPath: outputPath ?? profile.outputPath, extraArgs: otherArgs };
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
