import type { ExportVariables } from '../export/types';
import { renderExportTemplates } from '../templates/template';
import { joinPath } from '../utils/pathUtils';

export const BUNDLED_SYNTAX_FILTERS = [
    '${luaFilterDir}/FencedDivExtendedSyntax.lua',
    '${luaFilterDir}/CustomLabelList.lua'
];

/**
 * Makes the reader and the filters of a preset know the syntax of the plugin. `source` is the text
 * of the note. If it is known, bundled filters which would change nothing in it are left out.
 */
export function resolveBundledSyntax(
    from: string,
    filters: string[],
    extraArgs: string[],
    variables: ExportVariables,
    source?: string
): { reader: string; filters: string[]; extraArgs: string[] } {
    const markdown = /^markdown((?:[+-].*)?)$/.exec(from);
    if (!markdown) return { reader: from, filters, extraArgs };

    const extraFilters = readLuaFilterArgs(extraArgs);
    const configured = new Set([...filters, ...extraFilters]);
    const bundled = renderExportTemplates(BUNDLED_SYNTAX_FILTERS, variables);
    // Other filters can add the syntax to a note without it, for example divs for callouts.
    const hasOtherFilters = filters.some(filter => filter && !bundled.includes(filter));
    const unused = source === undefined || hasOtherFilters ? [] : findUnusedFilters(bundled, source, from);
    const resolved = filters.filter(filter => !unused.includes(filter));
    const resolvedExtraArgs = [...extraArgs];
    for (const [index, filter] of bundled.entries()) {
        if (configured.has(filter) || unused.includes(filter)) continue;
        // A missing later filter must also follow earlier bundled filters
        // supplied in extra args, where Pandoc executes them in argument order.
        if (bundled.slice(0, index).some(value => extraFilters.includes(value))) {
            resolvedExtraArgs.push('--lua-filter', filter);
            continue;
        }
        const next = resolved.findIndex(value => bundled.slice(index + 1).includes(value));
        resolved.splice(next < 0 ? resolved.length : next, 0, filter);
    }
    return {
        reader: customLabelReader(variables) + markdown[1],
        filters: resolved,
        extraArgs: resolvedExtraArgs
    };
}

/** The reader for a preset which names all its filters. The one for custom labels needs the reader of the plugin. */
export function readerForFilters(from: string, filters: string[], variables: ExportVariables): string {
    const modifiers = /^markdown((?:[+-].*)?)$/.exec(from)?.[1];
    const [, customLabels] = renderExportTemplates(BUNDLED_SYNTAX_FILTERS, variables);
    return modifiers !== undefined && filters.includes(customLabels) ? customLabelReader(variables) + modifiers : from;
}

function customLabelReader({ luaFilterDir }: ExportVariables): string {
    return joinPath(luaFilterDir, 'CustomLabelReader.lua');
}

function findUnusedFilters([fencedDivs, customLabels]: string[], source: string, from: string): string[] {
    return [
        ...(mayHaveDivs(source, from) ? [] : [fencedDivs]),
        ...(source.includes('{::') ? [] : [customLabels])
    ];
}

/** Also true for code with these characters, as a filter too many does no harm. */
function mayHaveDivs(source: string, from: string): boolean {
    const readsCalloutsAsDivs = from.includes('+alerts');
    return /:::|<div/i.test(source) || (readsCalloutsAsDivs && source.includes('[!'));
}

function readLuaFilterArgs(args: string[]): string[] {
    const filters: string[] = [];
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--lua-filter' || arg === '-L') {
            const value = args[++index];
            if (value) filters.push(value);
        } else if (arg.startsWith('--lua-filter=')) {
            filters.push(arg.slice('--lua-filter='.length));
        } else if (arg.startsWith('-L') && arg.length > 2) {
            filters.push(arg.slice(2));
        }
    }
    return filters;
}
