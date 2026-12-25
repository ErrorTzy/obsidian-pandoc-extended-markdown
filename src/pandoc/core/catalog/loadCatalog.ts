import { findPandocVersion, runPandoc } from '../pandocCall';
import { createBundledCatalog, withHighlightStyles } from './bundledCatalog';
import { BUNDLED_EXTENSION_DESCRIPTIONS } from './extensionDescriptions';
import { parseExtensionListOutput } from './formatExtensions';
import { parsePandocHelp } from './helpOptions';
import { parsePandocExtensionDescriptions } from './manPageExtensions';
import { parsePandocManPage } from './manPageOptions';
import { addMissingOptions } from './optionSpecs';
import type { PandocRunResult } from '../export/types';
import type { PandocCallOptions } from '../pandocCall';
import type { PandocSystemPort } from '../ports';
import type { FormatExtensionSpec, OptionSpec, PandocOptionCatalog } from '../types';

type PandocQuery = (...args: string[]) => Promise<string>;

/** Asks the installed Pandoc for its options, formats and extensions. Without one, the bundled catalog is all. */
export async function loadPandocOptionCatalog(
    system: Pick<PandocSystemPort, 'runProcess' | 'runShell'>,
    options: PandocCallOptions = {}
): Promise<PandocOptionCatalog> {
    const bundled = createBundledCatalog();
    if (!await findPandocVersion(system, options)) return bundled;

    const query: PandocQuery = async (...args) => outputOf(await runPandoc(system, args, options));
    const [manPage, inputFormats, outputFormats, styles] = await Promise.all([
        system.runShell({ command: 'man pandoc | col -b', env: options.env }).then(outputOf),
        query('--list-input-formats').then(parseListOutput),
        query('--list-output-formats').then(parseListOutput),
        query('--list-highlight-styles').then(parseListOutput)
    ]);

    const pandocOptions = await loadOptions(manPage, query, bundled.options);
    return {
        options: styles.length > 0 ? withHighlightStyles(pandocOptions, styles) : pandocOptions,
        inputFormats,
        outputFormats,
        extensionDescriptions: {
            ...BUNDLED_EXTENSION_DESCRIPTIONS,
            ...parsePandocExtensionDescriptions(manPage)
        },
        formatExtensions: await loadFormatExtensions([...inputFormats, ...outputFormats], query)
    };
}

/**
 * The manual describes the options best, but it is missing on Windows, and it is the one of the
 * system even if the settings name another Pandoc. `--help` knows less than the bundled options.
 */
async function loadOptions(
    manPage: string,
    query: PandocQuery,
    bundledOptions: OptionSpec[]
): Promise<OptionSpec[]> {
    const manOptions = parsePandocManPage(manPage);
    return manOptions.length > 0 ?
        addMissingOptions(manOptions, bundledOptions) :
        addMissingOptions(bundledOptions, parsePandocHelp(await query('--help')));
}

async function loadFormatExtensions(
    formats: string[],
    query: PandocQuery
): Promise<Record<string, FormatExtensionSpec[]>> {
    return Object.fromEntries(await Promise.all(Array.from(new Set(formats), async format =>
        [format, parseExtensionListOutput(await query(`--list-extensions=${format}`))] as const)));
}

function parseListOutput(text: string): string[] {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function outputOf(result: PandocRunResult): string {
    return result.ok ? result.stdout : '';
}
