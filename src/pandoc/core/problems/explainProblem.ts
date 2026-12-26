import {
    explainInvalidSource,
    explainInvalidStyle,
    explainLostStyle,
    explainUnknownSources
} from '../citations/citationProblems';
import { describeMissingLatex, describeMissingPandoc, findPackageCommand } from './installGuides';
import { describeIncompatibleEngine, suggestOtherEngine } from './incompatibleEngine';
import { MISSING_CHARACTER } from './missingCharacters';
import type { PandocRunResult } from '../export/types';
import type { LatexEngine } from '../pdf/pdfOptions';
import type { PandocSystemPort } from '../ports';
import type { PandocProblem, PandocProblemAction } from './types';

export interface ProblemContext {
    system: Pick<PandocSystemPort, 'findProgram' | 'platform'>;
    env?: Record<string, string>;
    /** Whether the preset names the engine for PDF files, so that “Use automatic” can help. */
    hasOwnEngine?: boolean;
    /** The engine which has made the PDF, if it is known. */
    engine?: LatexEngine;
    /** Whether the user can choose a font for the note. */
    canChooseFont?: boolean;
}

type Explanation = Omit<PandocProblem, 'actions' | 'details'> & { actions?: PandocProblemAction[] };
type Explain = (match: RegExpExecArray, output: string) => Explanation;

const MAX_LISTED = 8;
const INVISIBLE = /[\p{Z}\p{C}\p{Variation_Selector}]/u;

/** What Pandoc and LaTeX write when they fail. The first pattern which matches explains it. */
const FAILURES: Array<[RegExp, Explain]> = [
    [/The font "([^"]+)" cannot be found/, ([, font]) => ({
        id: 'font-not-found',
        title: `LaTeX cannot find the font “${font}”.`,
        explanation: 'It may have another name, or not be installed for all users of this computer.',
        actions: ['choose-font']
    })],
    [/File [`'"]?([^`'"\s]+\.(?:sty|cls|def|ldf))['"]? not found/, ([, file]) => ({
        id: 'package-missing',
        title: `The LaTeX package “${file.replace(/\.\w+$/, '')}” is missing.`,
        explanation: 'Your LaTeX has only a part of all packages. Install this one, and try again.',
        actions: ['check-again']
    })],
    [/Unicode character (\S+)/, (_match, output) => ({
        id: 'characters-missing',
        title: 'LaTeX cannot typeset some characters of this note.',
        explanation: `The PDF engine of this preset does not know ${listCharacters(output, /Unicode character (\S+)/g)}.`,
        actions: ['choose-font']
    })],
    [/Unknown option (-\S+?)\.?\s/, ([, option]) => describeOldPandoc(`the option ${option}`)],
    [/[Uu]nrecognized option [`']?([^\s`']+)/, ([, option]) => describeOldPandoc(`the option ${option}`)],
    [/Unknown (?:input|output) format\s+(\S+)|Unknown (?:reader|writer): (\S+)/, ([, format, name]) =>
        describeOldPandoc(`the format ${(format ?? name).split('/').pop()}`)],
    // Before the next one, as our filters can also be missing.
    [/cannot open ([^\n]+?):? \(?No such file/, explainMissingFile],
    [/(CitationOutput|CustomLabelReader|CustomLabelList|FencedDivExtendedSyntax)\.lua/, () => ({
        id: 'pandoc-old',
        title: 'This version of Pandoc is probably too old.',
        explanation: 'It could not run the filters of this plugin. Install the newest version, and try again.',
        actions: ['get-pandoc', 'check-again'],
        url: 'https://pandoc.org/installing.html'
    })],
    [/permission denied|access is denied|resource busy|file is locked|being used by another process|\bE(?:ACCES|PERM|BUSY)\b/i,
        (_match, output) => ({
            id: 'file-locked',
            title: 'The file could not be written.',
            explanation: `${quoteFile(/^(?:pandoc: )?(.+?): (?:withBinaryFile|openBinaryFile|openFile)/m, output)
            }Close it if it is open in another program such as Word, and try again. Else choose another folder.`,
            actions: ['check-again']
        })],
    [/Error parsing YAML metadata/, () => ({
        id: 'properties-invalid',
        title: 'The properties of this note cannot be read.',
        explanation: 'Check the lines between the two --- at the top of the note, in source mode.',
        actions: ['check-again']
    })],
    [/^(?:pandoc: )?(.+?): (?:withBinaryFile|openBinaryFile|openFile): does not exist/m, explainMissingFile],
    [/File '?([^'\n]+?\.csl)'? not found in resource path/, ([, file]) => explainLostStyle(file)],
    [/Citeproc(?:Parse|XML)Error/, explainInvalidStyle],
    [/Error reading bibliography file '?([^'\n]+?)'?:\s*(?:\((line \d+))?/, ([, file, place]) =>
        explainInvalidSource(file, place)],
    [/File '?([^'\n]+?)'? not found in resource path/, explainMissingFile],
    [/Could not find data file '?([^'\n]+)/, explainMissingFile],
    [/Could not find executable (\S+)/, explainMissingFile],
    [/File [`'"]?([^`'"\n]+)['"]? not found/, explainMissingFile],
    [/Error producing PDF|^! /m, (_match, output) => ({
        id: 'latex-failed',
        title: 'LaTeX could not typeset this note.',
        explanation: firstMeaningfulLine(output.slice(Math.max(0, output.search(/^! /m)))),
        actions: ['check-again']
    })]
];

/** Explains why a run has failed. */
export async function explainFailure(result: PandocRunResult, context: ProblemContext): Promise<PandocProblem> {
    const { system, env, hasOwnEngine } = context;
    if (result.isMissing) return describeMissingPandoc(system, env);

    const details = [result.error, result.stderr].filter(Boolean).join('\n').trim();
    // LaTeX breaks its messages into lines, and fontspec starts each with its name.
    const output = `${details.replace(/\s*\n\(fontspec\)\s+/g, ' ')}\n`;
    const engine = /'?([^\s']+)'? not found\. Please select a different --pdf-engine/.exec(output)?.[1];
    if (engine) return explainMissingEngine(engine, details, context);

    const incompatible = await describeIncompatibleEngine(output, context);
    if (incompatible) return { ...incompatible, details };

    for (const [pattern, explain] of FAILURES) {
        const match = pattern.exec(output);
        if (!match) continue;
        const explanation = explain(match, output);
        return {
            ...explanation,
            installCommand: explanation.id === 'package-missing' ?
                await findPackageCommand(system, match[1], env) :
                undefined,
            actions: chooseActions(explanation.actions, context, hasOwnEngine && isAboutLatex(explanation)),
            details,
            ...(explanation.id === 'latex-failed' ? await suggestOtherEngine(explanation.actions, context) : {})
        };
    }

    return {
        id: 'unknown',
        title: 'The export did not work.',
        explanation: firstMeaningfulLine(output),
        actions: chooseActions([], context, hasOwnEngine && /--pdf-engine/.test(output)),
        details
    };
}

/** Finds what a file lacks, although Pandoc has succeeded. */
export function explainWarnings(stderr: string, context: Pick<ProblemContext, 'canChooseFont'>): PandocProblem | undefined {
    const details = stderr.trim();
    const characters = listCharacters(stderr, MISSING_CHARACTER);
    if (characters) {
        return {
            id: 'characters-missing',
            title: 'Some characters are missing in the PDF.',
            explanation: `The fonts do not have ${characters}.`,
            actions: chooseActions(['choose-font'], context, false),
            details
        };
    }

    const files = unique(Array.from(
        stderr.matchAll(/Could not fetch resource ['"]?(.+?)['"]?(?:: replacing image.*)?$/gm),
        ([, file]) => file
    ));
    if (files.length === 0) return explainLostSources(details);
    return {
        id: 'file-missing',
        title: files.length === 1 ? 'An image was not found.' : 'Some images were not found.',
        explanation: `The file is without ${listWithEnd(files)}. Check that the names are right.`,
        actions: ['copy-details'],
        details
    };
}

function explainLostSources(details: string): PandocProblem | undefined {
    const keys = unique(Array.from(details.matchAll(/Citeproc: citation (\S+) not found/g), ([, key]) => key));
    return keys.length > 0 ? { ...explainUnknownSources(keys), details } : undefined;
}

async function explainMissingEngine(
    engine: string,
    details: string,
    { system, env, hasOwnEngine }: ProblemContext
): Promise<PandocProblem> {
    if (!hasOwnEngine) return { ...await describeMissingLatex(system, env), details };

    return {
        id: 'engine-missing',
        title: `“${engine}” is not installed.`,
        explanation: 'This preset makes PDF files with it. The plugin can choose a program which is installed.',
        actions: ['use-automatic', 'check-again', 'copy-details'],
        details
    };
}

function describeOldPandoc(feature: string): Explanation {
    return {
        id: 'pandoc-old',
        title: `Pandoc does not know ${feature}.`,
        explanation: 'If the name is right, your version of Pandoc is too old for it.',
        actions: ['get-pandoc', 'check-again'],
        url: 'https://pandoc.org/installing.html'
    };
}

function explainMissingFile([, file]: RegExpExecArray): Explanation {
    return {
        id: 'file-missing',
        title: 'A file was not found.',
        explanation: `The export needs “${file.trim()}”. Check that the name is right.`,
        actions: ['check-again']
    };
}

function chooseActions(
    actions: PandocProblemAction[] = [],
    { canChooseFont }: Pick<ProblemContext, 'canChooseFont'>,
    canUseAutomatic = false
): PandocProblemAction[] {
    return [
        ...(canUseAutomatic ? ['use-automatic' as const] : []),
        ...actions.filter(action => action !== 'choose-font' || canChooseFont),
        'copy-details'
    ];
}

function isAboutLatex({ id }: Explanation): boolean {
    return ['characters-missing', 'font-not-found', 'latex-failed', 'package-missing'].includes(id);
}

function listCharacters(output: string, pattern: RegExp): string {
    const characters = unique(Array.from(output.matchAll(pattern), ([, character]) => character))
        .filter(character => !INVISIBLE.test(character));
    return listWithEnd(characters);
}

function listWithEnd(items: string[]): string {
    return items.slice(0, MAX_LISTED).join(', ') + (items.length > MAX_LISTED ? ', …' : '');
}

function quoteFile(pattern: RegExp, output: string): string {
    const file = pattern.exec(output)?.[1];
    return file ? `“${file}” is protected or in use. ` : '';
}

function firstMeaningfulLine(output: string): string {
    const lines = output.split('\n').map(line => line.trim());
    return lines.find(line => /\p{L}/u.test(line) && !/^\[(?:WARNING|INFO)\]|^Error producing PDF|^HasCallStack/.test(line)) ??
        'There was no message.';
}

function unique<T>(items: T[]): T[] {
    return [...new Set(items)];
}
