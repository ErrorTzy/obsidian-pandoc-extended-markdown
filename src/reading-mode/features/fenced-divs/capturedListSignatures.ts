import { MarkdownRenderChild, MarkdownRenderer } from 'obsidian';

import { getDocumentLines } from '../../utils/documentAnalysis';
import { readRenderedText, renderMarkdownFragment } from '../../utils/fragmentRenderer';
import { ReadingModeContext } from '../../pipeline/types';

import { CapturedListClosing, getRenderedListSignature, inspectCapturedListClosing } from './capturedListClosing';
import { ListClosing, findClosingsWithWords, findListClosings } from './listClosings';
import { CapturedListClosingSignatures } from './types';

/** From how many of its items a list is rendered at most, to find out where it starts. */
const MAX_RENDERED_STARTS = 50;

/**
 * Find the source of the lists which end with a closing in this preview. Most have the words
 * of their source. For others, the possible sources are rendered by the host, including its
 * inline extensions; links, code and other inline syntax are never guessed from source regexes.
 */
export async function prepareCapturedListClosingSignatures(
    root: HTMLElement,
    sourceText: string,
    context: ReadingModeContext,
    isCurrent: () => boolean
): Promise<CapturedListClosingSignatures> {
    const signatures: CapturedListClosingSignatures = new Map();
    const closings = findListClosings(sourceText, context.config);
    if (closings.all.length === 0) {
        return signatures;
    }
    /** The lists which each closing can belong to, going by the words of its source. */
    const targets = new Map<ListClosing, Set<string>>();
    const captures = findCaptures(root);
    captures.forEach(({ marker, signature }) => {
        findClosingsWithWords(closings, signature).forEach(closing => {
            const start = closing.marker === marker ? findStart(closing, signature) : null;
            if (start !== null) {
                signatures.set(closing.lineIndex, new Map([[start, signature]]));
            } else if (closing.marker === marker) {
                targets.set(closing, (targets.get(closing) ?? new Set()).add(signature));
            }
        });
    });
    if (!context.app || typeof MarkdownRenderer?.render !== 'function') {
        return signatures;
    }

    const addRenderedStart = async (closing: ListClosing, expected: Set<string>): Promise<void> => {
        if (!signatures.has(closing.lineIndex)) {
            const match = await findRenderedStart(
                closing, expected, getDocumentLines(sourceText), context, isCurrent);
            if (match) {
                signatures.set(closing.lineIndex, new Map([match]));
            }
        }
    };
    for (const [closing, expected] of Array.from(targets)) {
        await addRenderedStart(closing, expected);
    }
    const missing = findMissingCaptures(captures, signatures);
    for (const closing of missing.size > 0 ? closings.all : []) {
        await addRenderedStart(closing, missing.get(closing.marker) ?? new Set());
    }
    return signatures;
}

type CapturedWords = Pick<CapturedListClosing, 'marker' | 'signature'>;

const knownCaptures = new WeakMap<Element, { html: string; capture: CapturedWords | null }>();

/** Find all captures, which are the same ones until Obsidian has rendered the whole note. */
function findCaptures(root: HTMLElement): CapturedWords[] {
    return Array.from(root.querySelectorAll('ul, ol'))
        .filter(list => !list.parentElement?.closest('ul, ol'))
        .flatMap(list => {
            const html = list.innerHTML;
            let known = knownCaptures.get(list);
            if (known?.html !== html) {
                known = { html, capture: inspectCapturedListClosing(list) };
                knownCaptures.set(list, known);
            }
            return known.capture ?? [];
        });
}

/** Get the words of the lists whose source has other words, by the markers of their closings. */
function findMissingCaptures(
    captures: CapturedWords[],
    signatures: CapturedListClosingSignatures
): Map<string, Set<string>> {
    const found = new Set(Array.from(signatures.values())
        .flatMap(starts => Array.from(starts.values())));
    const missing = new Map<string, Set<string>>();
    captures.filter(({ signature }) => signature && !found.has(signature))
        .forEach(({ marker, signature }) =>
            missing.set(marker, (missing.get(marker) ?? new Set()).add(signature)));
    return missing;
}

/** Find the line where the source of a list starts if it has the same words. */
function findStart({ starts, words }: ListClosing, signature: string): number | null {
    const offset = words.length - signature.length;
    if (!signature || !words.endsWith(signature)) {
        return null;
    }
    return starts.find(({ wordOffset }) => wordOffset === offset)?.lineIndex ?? null;
}

async function findRenderedStart(
    closing: ListClosing,
    targets: ReadonlySet<string>,
    sourceLines: string[],
    context: ReadingModeContext,
    isCurrent: () => boolean
): Promise<[number, string] | null> {
    const starts = [
        ...closing.starts.filter(({ isNewList }) => isNewList),
        ...closing.starts.filter(({ isNewList }) => !isNewList)
    ].slice(0, MAX_RENDERED_STARTS);
    for (const { lineIndex } of starts) {
        if (!isCurrent() || targets.size === 0) {
            return null;
        }
        const source = sourceLines.slice(lineIndex, closing.lineIndex).join('\n');
        const signature = await readRenderedText(
            `closed list ${source}`, context, () => renderSourceSignature(source, context));
        if (signature && targets.has(signature)) {
            return [lineIndex, signature];
        }
    }
    return null;
}

async function renderSourceSignature(source: string, context: ReadingModeContext): Promise<string | null> {
    const target = document.createElement('div');
    const child = new MarkdownRenderChild(target);
    child.load();
    try {
        await renderMarkdownFragment(source, target, context, child);
        return getRenderedListSignature(target);
    } catch {
        return null;
    } finally {
        child.unload();
    }
}
