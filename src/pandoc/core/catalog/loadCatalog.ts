import { findPandocVersion, QUERY_TIMEOUT_MS, runPandoc } from '../pandocCall';
import { createBundledCatalog, withHighlightStyles } from './bundledCatalog';
import { BUNDLED_EXTENSION_DESCRIPTIONS } from './extensionDescriptions';
import { EXTENSION_LIST_SCRIPT, parseExtensionList } from './formatExtensions';
import { parsePandocHelp } from './helpOptions';
import { parsePandocExtensionDescriptions } from './manPageExtensions';
import { parsePandocManPage } from './manPageOptions';
import { addMissingOptions } from './optionSpecs';
import type { PandocRunResult } from '../export/types';
import type { PandocCallOptions } from '../pandocCall';
import type { PandocCatalogCachePort, PandocSystemPort } from '../ports';
import type { OptionSpec, PandocOptionCatalog } from '../types';

type PandocQuery = (...args: string[]) => Promise<string>;

/**
 * The options, formats and extensions of the installed Pandoc, which is only asked for them if its
 * version is not in the cache. Without Pandoc, the bundled catalog is all.
 */
export async function loadPandocOptionCatalog(
    system: Pick<PandocSystemPort, 'findProgram' | 'runProcess' | 'runShell'>,
    options: PandocCallOptions,
    cache: PandocCatalogCachePort
): Promise<PandocOptionCatalog> {
    const version = await findPandocVersion(system, options);
    if (!version) return createBundledCatalog();

    const cached = await cache.read(version);
    if (cached) return cached;

    const catalog = await askForCatalog(system, options);
    const hasAnswers = catalog.inputFormats.length > 0 && catalog.outputFormats.length > 0 &&
        Object.keys(catalog.formatExtensions).length > 0;
    if (hasAnswers) await cache.write(version, catalog);
    return catalog;
}

async function askForCatalog(
    system: Pick<PandocSystemPort, 'findProgram' | 'runProcess' | 'runShell'>,
    options: PandocCallOptions
): Promise<PandocOptionCatalog> {
    const timeoutMs = QUERY_TIMEOUT_MS;
    const query: PandocQuery = async (...args) =>
        outputOf(await runPandoc(system, args, { ...options, timeoutMs }));
    const [manPage, inputFormats, outputFormats, styles, formatExtensions] = await Promise.all([
        system.runShell({ command: 'man pandoc | col -b', env: options.env, timeoutMs }).then(outputOf),
        query('--list-input-formats').then(parseListOutput),
        query('--list-output-formats').then(parseListOutput),
        query('--list-highlight-styles').then(parseListOutput),
        query('lua', '-e', EXTENSION_LIST_SCRIPT).then(parseExtensionList)
    ]);

    const pandocOptions = await loadOptions(manPage, query);
    return {
        options: styles.length > 0 ? withHighlightStyles(pandocOptions, styles) : pandocOptions,
        inputFormats,
        outputFormats,
        extensionDescriptions: {
            ...BUNDLED_EXTENSION_DESCRIPTIONS,
            ...parsePandocExtensionDescriptions(manPage)
        },
        formatExtensions
    };
}

/**
 * The manual describes the options best, but it is missing on Windows, and it is the one of the
 * system even if the settings name another Pandoc. `--help` knows less than the bundled options.
 */
async function loadOptions(manPage: string, query: PandocQuery): Promise<OptionSpec[]> {
    const bundledOptions = createBundledCatalog().options;
    const manOptions = parsePandocManPage(manPage);
    return manOptions.length > 0 ?
        addMissingOptions(manOptions, bundledOptions) :
        addMissingOptions(bundledOptions, parsePandocHelp(await query('--help')));
}

function parseListOutput(text: string): string[] {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function outputOf(result: PandocRunResult): string {
    return result.ok ? result.stdout : '';
}
