import { basename } from '../utils/pathUtils';
import { findBundledStyle } from './styles';
import type { PandocProblem } from '../problems/types';
import type { StyleState } from './citationLibrary';
import type { CitationOrigin, CitationPlan } from './citationPlan';

const PLACES: Record<CitationOrigin, string> = {
    note: 'This note names it',
    preset: 'This preset names it',
    settings: 'It is the default in the settings'
};
const KNOWN_FORMATS = 'Pandoc knows .bib, .json, and .yaml files, such as Zotero writes.';

export function describeSourceProblem(
    { defaultSource, sources }: Pick<CitationPlan, 'defaultSource' | 'sources'>
): PandocProblem | undefined {
    const lost = sources.find(({ isMissing }) => isMissing);
    if (!lost) return undefined;
    return {
        id: 'source-missing',
        title: `The file “${lost.name}” is gone.`,
        explanation: `${PLACES[lost.origin]} for the sources of the citations. Nothing was written.`,
        actions: ['find-source', ...(defaultSource ? ['use-default-source' as const] : []), 'keep-citations']
    };
}

export function describeStyleProblem(
    { defaultStyle, style }: Pick<CitationPlan, 'defaultStyle' | 'style'>,
    state?: StyleState
): PandocProblem | undefined {
    const file = `“${basename(style.path)}”`;
    const defaultName = findBundledStyle(defaultStyle)?.name ?? basename(defaultStyle);
    if (style.parent) {
        // Pandoc would download the other one, but exports should not need a connection.
        return {
            id: 'style-invalid',
            title: `The file ${file} only refers to another style.`,
            explanation: `Its rules are in the style “${style.parent}”. Add the file of that one. Nothing was written. ` +
                `The default is “${defaultName}”.`,
            actions: ['choose-style', 'find-style', 'use-default-style']
        };
    }
    if (state?.state !== 'missing' && state?.state !== 'invalid') return undefined;
    const isMissing = state.state === 'missing';
    return {
        id: isMissing ? 'style-missing' : 'style-invalid',
        title: isMissing ? `The file ${file} is gone.` : `The file ${file} is not a citation style.`,
        explanation: `${PLACES[style.origin ?? 'settings']} as the style of the citations. Nothing was written. ` +
            `The default is “${defaultName}”.`,
        actions: ['choose-style', 'find-style', 'use-default-style']
    };
}

/** What Pandoc says about a style which only it could look for. */
export function explainLostStyle(file: string): Omit<PandocProblem, 'details'> {
    return {
        id: 'style-missing',
        title: `The citation style “${basename(file)}” was not found.`,
        explanation: 'This note or its preset names it as the style of the citations.',
        actions: ['choose-style', 'find-style', 'use-default-style']
    };
}

export function explainInvalidStyle(): Omit<PandocProblem, 'details'> {
    return {
        id: 'style-invalid',
        title: 'The citation style cannot be read.',
        explanation: 'Its file is broken, or not a citation style.',
        actions: ['choose-style', 'find-style', 'use-default-style']
    };
}

export function explainInvalidSource(file: string, place = ''): Omit<PandocProblem, 'details'> {
    return {
        id: 'source-invalid',
        title: `“${basename(file)}” cannot be read as a list of sources.`,
        explanation: `${place ? `There is a mistake near ${place}. ` : ''}${KNOWN_FORMATS}`,
        actions: ['check-again', 'find-source', 'keep-citations']
    };
}

export function explainUnknownSources(keys: string[]): Omit<PandocProblem, 'details'> {
    const names = keys.slice(0, 8).map(key => `“${key}”`).join(', ') + (keys.length > 8 ? ', …' : '');
    return {
        id: 'sources-unknown',
        title: keys.length === 1 ? 'A source was not found.' : 'Some sources were not found.',
        explanation: `The list of sources does not have ${names}. The file has a question mark there.`,
        actions: ['copy-details']
    };
}
