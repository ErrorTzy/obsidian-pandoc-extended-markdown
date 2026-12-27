import {
    explainInvalidSource,
    explainInvalidStyle,
    explainLostStyle,
    explainUnknownSources
} from '../citations/citationProblems';
import { describeMissingLatex, describeMissingPandoc, findPackageCommand } from './installGuides';
import { describeIncompatibleEngine, suggestOtherEngine, suggestUnicodeEngine } from './incompatibleEngine';
import { readLostCharacters } from './missingCharacters';
import type { PandocRunResult } from '../export/types';
import type { LatexEngine, PdfOptionSource } from '../pdf/pdfOptions';
import type { PandocSystemPort } from '../ports';
import type { PandocProblem, PandocProblemAction } from './types';

export interface ProblemContext {
    system: Pick<PandocSystemPort, 'findProgram' | 'platform' | 'readText'>;
    env?: Record<string, string>;
    /** Who has named the engine for PDF files, if not the plugin. “Use automatic” only changes a preset. */
    engineSetBy?: PdfOptionSource;
    /** The engine which has made the PDF, if it is known. */
    engine?: LatexEngine;
    /** Whether the user can choose a font for the note. */
    canChooseFont?: boolean;
}

type Explanation = Omit<PandocProblem, 'actions' | 'details'> & { actions?: PandocProblemAction[] };
type Explain = (match: RegExpExecArray, output: string, context: ProblemContext) => Explanation | Promise<Explanation>;

const MAX_LISTED = 8;
const INVISIBLE = /[\p{Z}\p{C}\p{Variation_Selector}]/u;
/** TeX begins a new line after so many characters, or bytes with pdfLaTeX, also inside of a name. */
const TEX_LINE_LENGTH = 79;
/** How Pandoc names a file which it cannot open, after its own name, which ends with `.exe` on Windows. */
const FILE_ERROR = /^(?:pandoc(?:\.exe)?: )?(.+?): (?:withFile|withBinaryFile|openBinaryFile|openFile)/m;
/** LaTeX names the character and then its code, such as `(U+200B)`. */
const UNKNOWN_CHARACTER = /Unicode character (\S+)(?:\s+\((U\+[0-9A-F]+)\))?/;

/**
 * What LaTeX writes if the engine is surely not the reason, although the message may name engines.
 * The rules of `FAILURES` hold here too.
 */
const LATEX_FAILURES: Array<[RegExp, Explain]> = [
    [/The font "([^"]+)" cannot be found/, ([, font]) => ({
        id: 'font-not-found',
        title: `LaTeX cannot find the font “${font}”.`,
        explanation: 'It may have another name, or not be installed for all users of this computer.',
        actions: ['choose-font']
    })],
    [/File [`'"]?([^`'"\s]+\.(?:sty|cls|def|ldf))['"]? not found/, async ([, file], _output, { system, env }) => ({
        id: 'package-missing',
        title: `The LaTeX ${nameLatexFile(file)} is missing.`,
        explanation: 'Your LaTeX has only a part of all packages. Install this one, and try again.',
        actions: ['check-again'],
        installCommand: await findPackageCommand(system, file, env)
    })],
    // Only pdfLaTeX writes this, which has no fonts to choose.
    [UNKNOWN_CHARACTER, (_match, output) => ({
        id: 'characters-missing',
        title: 'LaTeX cannot typeset some characters of this note.',
        explanation: `pdfLaTeX does not know ${listUnknownCharacters(output)}.`
    })]
];

/**
 * What Pandoc and LaTeX write when they fail. The first pattern which matches explains it. All that
 * a row returns is shown. `explainFailure()` adds “Copy details”, and the actions which change the engine.
 * A new id about LaTeX also goes into `isAboutLatex()`.
 */
const FAILURES: Array<[RegExp, Explain]> = [
    [/Unknown option (-\S+?)\.?\s/, ([, option]) => describeOldPandoc(`the option ${option}`)],
    [/[Uu]nrecognized option [`']?([^\s`']+)/, ([, option]) => describeOldPandoc(`the option ${option}`)],
    [/Unknown (?:input|output) format\s+(\S+)|Unknown (?:reader|writer): (\S+)/, ([, format, name]) =>
        describeOldPandoc(`the format ${(format ?? name).split('/').pop()}`)],
    // Before the next one, as our filters can also be missing.
    [/cannot open ([^\n]+?):? \(?No such file/, explainMissingFile],
    [/(CitationOutput|CustomLabelReader|CustomLabelList|CustomLabelSupport|FencedDivExtendedSyntax|SlideTables)\.lua/, () => ({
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
            explanation: `${quoteFile(FILE_ERROR, output)
            }Close it if it is open in another program such as Word, and try again. Else choose another folder.`,
            actions: ['check-again']
        })],
    [/Error parsing YAML metadata/, () => ({
        id: 'properties-invalid',
        title: 'The properties of this note cannot be read.',
        explanation: 'Check the lines between the two --- at the top of the note, in source mode.',
        actions: ['check-again']
    })],
    [new RegExp(`${FILE_ERROR.source}: does not exist`, 'm'), explainMissingFile],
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
    const { system, env } = context;
    if (result.isMissing) return describeMissingPandoc(system, env);

    const details = [result.error, result.stderr].filter(Boolean).join('\n').trim();
    // LaTeX breaks its messages into lines, and fontspec starts each with its name.
    const output = `${joinBrokenLines(details.replace(/\r\n?/g, '\n')).replace(/\s*\n\(fontspec\)\s+/g, ' ')}\n`;
    const engine = /'?([^\s']+)'? not found\. Please select a different --pdf-engine/.exec(output)?.[1];
    if (engine) return explainMissingEngine(engine, details, context);

    const certain = await findExplanation(LATEX_FAILURES, output, context);
    if (certain) return { ...certain, details };
    const incompatible = await describeIncompatibleEngine(output, context);
    if (incompatible) return { ...incompatible, details };
    const explained = await findExplanation(FAILURES, output, context);
    if (explained) return { ...explained, details };

    return {
        id: 'unknown',
        title: 'The export did not work.',
        explanation: firstMeaningfulLine(output),
        actions: chooseActions([], context, hasOwnEngine(context) && /--pdf-engine/.test(output)),
        details
    };
}

async function findExplanation(
    failures: Array<[RegExp, Explain]>,
    output: string,
    context: ProblemContext
): Promise<Omit<PandocProblem, 'details'> | undefined> {
    const canUseAutomatic = hasOwnEngine(context);
    for (const [pattern, explain] of failures) {
        const match = pattern.exec(output);
        if (!match) continue;
        const explanation = await explain(match, output, context);
        return {
            ...explanation,
            actions: chooseActions(explanation.actions, context, canUseAutomatic && isAboutLatex(explanation)),
            ...(explanation.id === 'latex-failed' ? await suggestOtherEngine(explanation.actions, context) : {}),
            // With an engine of the preset, the plugin chooses a better one itself.
            ...(explanation.id === 'characters-missing' && !canUseAutomatic ? await suggestUnicodeEngine(context) : {})
        };
    }
    return undefined;
}

/** Finds what a file lacks, although Pandoc has succeeded. */
export function explainWarnings(stderr: string, context: Pick<ProblemContext, 'canChooseFont'>): PandocProblem | undefined {
    const details = stderr.trim();
    const lost = readLostCharacters(stderr);
    const characters = listWithEnd(lost.characters.filter(character => !INVISIBLE.test(character)));
    if (characters || lost.hasUnnamed) {
        return {
            id: 'characters-missing',
            title: 'Some characters are missing in the PDF.',
            explanation: [
                characters && `The fonts do not have ${characters}.`,
                lost.hasUnnamed && 'LaTeX does not say which characters its own fonts lack.'
            ].filter(Boolean).join(' '),
            actions: chooseActions(characters ? ['choose-font'] : [], context, false),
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
    { system, env, engineSetBy }: ProblemContext
): Promise<PandocProblem> {
    // The plugin has chosen the engine, or Pandoc its own, so that LaTeX is missing.
    if (!engineSetBy) return { ...await describeMissingLatex(system, env), details };

    return {
        id: 'engine-missing',
        title: `“${engine}” is not installed.`,
        ...(engineSetBy === 'preset' ? {
            explanation: 'This preset makes PDF files with it. The plugin can choose a program which is installed.',
            actions: ['use-automatic', 'check-again', 'copy-details']
        } : {
            explanation: 'The property pdf-engine of this note names it. Install it, or remove the property, ' +
                'and the plugin chooses a program which is installed.',
            actions: ['check-again', 'copy-details']
        }),
        details
    };
}

/** Whether the preset names the engine, so that “Use automatic” can help. */
function hasOwnEngine({ engineSetBy }: ProblemContext): boolean {
    return engineSetBy === 'preset';
}

/** Joins the lines of a message of LaTeX which are full with the next one, so that names are whole again. */
function joinBrokenLines(output: string): string {
    const start = output.search(/^! /m);
    if (start < 0) return output;
    const isFull = (line: string) => line.length === TEX_LINE_LENGTH || countBytes(line) === TEX_LINE_LENGTH;

    return output.slice(0, start) +
        output.slice(start).split('\n').map(line => isFull(line) ? line : `${line}\n`).join('').replace(/\n$/, '');
}

/** The length of a text in UTF-8. */
function countBytes(text: string): number {
    return Array.from(text, character => character.codePointAt(0)!)
        .reduce((sum, code) => sum + (code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4), 0);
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

/** What the user has asked for: a package, a class, or else the file as LaTeX names it. */
function nameLatexFile(file: string): string {
    const [, name, extension] = /^(.*)\.(\w+)$/.exec(file) ?? [];
    const kind = { sty: 'package', cls: 'class' }[extension];
    return kind ? `${kind} “${name}”` : `file “${file}”`;
}

function isAboutLatex({ id }: Explanation): boolean {
    return ['characters-missing', 'font-not-found', 'latex-failed', 'package-missing'].includes(id);
}

/** Characters which cannot be seen are named by their code. */
function listUnknownCharacters(output: string): string {
    const characters = Array.from(output.matchAll(new RegExp(UNKNOWN_CHARACTER, 'g')), ([, character, code]) =>
        INVISIBLE.test(character) ? code ?? 'a character which cannot be seen' : character);
    return listWithEnd(unique(characters));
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
