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
