import { findPandocVersion, QUERY_TIMEOUT_MS, runPandoc } from '../pandocCall';
import { createBundledCatalog, withHighlightStyles } from './bundledCatalog';
import { BUNDLED_EXTENSION_DESCRIPTIONS } from './extensionDescriptions';
import { EXTENSION_LIST_SCRIPT, parseExtensionList } from './formatExtensions';
import { parsePandocHelp } from './helpOptions';
import { parsePandocExtensionDescriptions } from './manPageExtensions';
import { parsePandocManPage } from './manPageOptions';
import { addMissingOptions, optionNames } from './optionSpecs';
import type { PandocRunResult } from '../export/types';
import type { PandocCallOptions } from '../pandocCall';
import type { PandocCatalogCachePort, PandocSystemPort } from '../ports';
import type { OptionSpec, PandocOptionCatalog } from '../types';

type PandocQuery = (...args: string[]) => Promise<string>;

/** `pandoc lua`, which lists the extensions, came with this version. */
const FIRST_VERSION_WITH_LUA = 3;

/**
 * Makes `man` write the same text wherever Obsidian was started: 80 columns, no pager, and no words
 * which are broken at the end of a line.
 */
const MAN_ENV = { MANWIDTH: '80', MANPAGER: 'cat', PAGER: 'cat', MANROFFOPT: '-rHY=0' };

/**
 * The options, formats and extensions of the installed Pandoc, which is only asked for them if its
 * version is not in the cache. Without Pandoc, the bundled catalog is all.
 */
export async function loadPandocOptionCatalog(
    system: Pick<PandocSystemPort, 'findProgram' | 'runProcess' | 'runShell'>,
    options: PandocCallOptions,
    cache: PandocCatalogCachePort,
    /** For a caller which needs the version too, so that Pandoc is asked once. */
    knownVersion?: Promise<string | undefined>
): Promise<PandocOptionCatalog> {
    const version = await (knownVersion ?? findPandocVersion(system, options));
    if (!version) return createBundledCatalog();

    const cached = await cache.read(version);
    if (cached) return cached;

    const catalog = await askForCatalog(system, options);
    if (hasAnswers(catalog, version)) await cache.write(version, catalog);
    return catalog;
}

/** Else Pandoc is asked again the next time. An older one never lists its extensions. */
function hasAnswers(catalog: PandocOptionCatalog, version: string): boolean {
    const hasExtensions = Object.keys(catalog.formatExtensions).length > 0;
    return catalog.inputFormats.length > 0 && catalog.outputFormats.length > 0 &&
        (hasExtensions || Number.parseInt(version, 10) < FIRST_VERSION_WITH_LUA);
}

async function askForCatalog(
    system: Pick<PandocSystemPort, 'findProgram' | 'runProcess' | 'runShell'>,
    options: PandocCallOptions
): Promise<PandocOptionCatalog> {
    const timeoutMs = QUERY_TIMEOUT_MS;
    const query: PandocQuery = async (...args) =>
        outputOf(await runPandoc(system, args, { ...options, timeoutMs }));
    const [manPage, inputFormats, outputFormats, styles, formatExtensions] = await Promise.all([
        system.runShell({ command: 'man pandoc | col -b', env: { ...options.env, ...MAN_ENV }, timeoutMs }).then(outputOf),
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
        // The manual only describes those which are new, as its texts are cut where an example begins.
        extensionDescriptions: {
            ...parsePandocExtensionDescriptions(manPage),
            ...BUNDLED_EXTENSION_DESCRIPTIONS
        },
        formatExtensions
    };
}

/**
 * `--help` of the installed Pandoc says which options there are, also of an older one, or of another
 * one than the manual of the system is for. It describes none of them, so that the manual does it,
 * and the bundled one where that is missing, as on Windows.
 */
async function loadOptions(manPage: string, query: PandocQuery): Promise<OptionSpec[]> {
    const described = addMissingOptions(parsePandocManPage(manPage), createBundledCatalog().options);
    const installed = parsePandocHelp(await query('--help'));
    if (installed.length === 0) return described;

    const names = new Set(installed.flatMap(optionNames));
    return addMissingOptions(described.filter(option => optionNames(option).some(name => names.has(name))), installed);
}

function parseListOutput(text: string): string[] {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function outputOf(result: PandocRunResult): string {
    return result.ok ? result.stdout : '';
}
