import { execFileSync } from 'child_process';
import { accessSync, constants, statSync } from 'fs';
import { delimiter, join, relative } from 'path';

type Runner = typeof it | typeof describe;

/** Pandoc and LaTeX are optional for development, so the specs which run them are skipped without them. */
export const itWithPandoc = itUnless(missingTools(['pandoc']));
export const describeWithPandoc = describeUnless(missingTools(['pandoc']));
/** For a PDF file and its text. A spec which needs more names it with `itUnless`. */
export const itWithLatex = itUnless(missingTools(['pandoc', 'xelatex', 'pdflatex', 'pdftotext']));

/** `it`, or an `it` which skips and says what is missing. */
export function itUnless(missing: string[]): typeof it {
    return runUnless(it, missing);
}

export function describeUnless(missing: string[]): typeof describe {
    return runUnless(describe, missing);
}

/**
 * Jest shows no reason for a skipped test and only counts them unless it is verbose. So the reason is in
 * the name of each test, and one line for the spec says it in every output.
 */
export function runUnless<T extends Runner>(runner: T, missing: string[], report = reportSkipped): T {
    if (missing.length === 0) return runner;

    const reason = `needs ${missing.join(', ')}`;
    const skip = runner.skip as unknown as SkippingRunner;
    let isReported = false;
    const rename = (name: string) => {
        if (!isReported) report(reason);
        isReported = true;
        return `${name} [skipped: ${reason}]`;
    };

    const skipping: SkippingRunner = (name, ...rest) => skip(rename(name), ...rest);
    skipping.each = (...table) => (name, ...rest) => skip.each(...table)(rename(name), ...rest);
    return skipping as unknown as T;
}

interface SkippingRunner {
    (name: string, ...rest: unknown[]): void;
    each: (...table: unknown[]) => (name: string, ...rest: unknown[]) => void;
}

function reportSkipped(reason: string): void {
    const spec = relative(process.cwd(), expect.getState().testPath ?? '');
    process.stderr.write(`SKIPPED tests in ${spec}: ${reason}\n`);
}

/** The programs of these which are not installed. */
export function missingTools(names: string[]): string[] {
    return names.filter(name => findTool(name) === undefined);
}

/** The path of an installed program. It is looked for here, as `which` is not on every system. */
export function findTool(name: string): string | undefined {
    const extensions = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE').split(';') : [''];
    const paths = (process.env.PATH ?? '').split(delimiter)
        .flatMap(folder => extensions.map(extension => join(folder, name + extension)));
    return paths.find(isExecutable);
}

function isExecutable(path: string): boolean {
    try {
        accessSync(path, constants.X_OK);
        return statSync(path).isFile();
    } catch {
        return false;
    }
}

/** The fonts of these which fontconfig does not find, named for a reason to skip. */
export function missingFonts(families: string[]): string[] {
    if (!findTool('fc-list')) return ['fc-list'];

    const hasFont = (family: string) => execFileSync('fc-list', [family, 'family'], { encoding: 'utf8' }).trim() !== '';
    return families.filter(family => !hasFont(family)).map(family => `the font ${family}`);
}

/** The version of the installed Pandoc, like `3.14`. */
export function readPandocVersion(): string | undefined {
    if (!findTool('pandoc')) return undefined;

    return /^pandoc (\S+)/.exec(execFileSync('pandoc', ['--version'], { encoding: 'utf8', timeout: 3000 }))?.[1];
}
