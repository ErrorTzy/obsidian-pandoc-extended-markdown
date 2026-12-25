import { App, MarkdownRenderChild, MarkdownRenderer } from 'obsidian';

import { keepLeadingRule } from '../../shared/rendering/fragmentStart';
import { getPandocContainerContent } from '../../shared/utils/pandocListMarkers';
import { getUsedLinkDefinitions } from '../../shared/tables/documentTables';
import { createTableOptions } from '../../shared/utils/tableOptions';
import { markEscapedBlocks } from '../../shared/textStyles/escapedText';
import { renderBlockTextStyles } from '../../shared/textStyles/textStyleMarkup';
import { getEnabledTextStyles } from '../../shared/textStyles/textStyles';
import { finishStyledFragment } from '../features/text-styles/textStyles';
import { readFullSourceText } from '../pipeline/sourceText';
import { ReadingModeContext } from '../pipeline/types';
import { getDocumentListAnalysis } from './documentAnalysis';
import { createDocumentCache } from './documentCache';
import { markInternalMarkdownFragment } from './internalFragment';

export { isInternalMarkdownFragment } from './internalFragment';

interface DocumentReferences {
    definitions: string[];
    /** Whether Obsidian also reads a definition as one, for those which were needed. */
    isAccepted: Map<string, Promise<boolean>>;
    /** What fragments were rendered as, by what was read from them and their source. */
    renderedTexts: Map<string, Promise<string | null>>;
}

const contextReferences = new WeakMap<ReadingModeContext, {
    fullSource: string | undefined;
    references: Promise<DocumentReferences>;
}>();

const findDocumentReferences = createDocumentCache((text, config): DocumentReferences => {
    const { referenceDefinitionRanges, sourceLines } = getDocumentListAnalysis(text, config);
    return {
        definitions: referenceDefinitionRanges.map(({ startIndex, endIndex }) => sourceLines
            .slice(startIndex, endIndex + 1).map(getPandocContainerContent).join('\n')),
        isAccepted: new Map(),
        renderedTexts: new Map()
    };
});

/**
 * Read a text which was rendered from a fragment. It is only rendered once for a document,
 * because the content of a preview changes often, for example whenever it is scrolled.
 */
export async function readRenderedText(
    key: string,
    context: ReadingModeContext,
    render: () => Promise<string | null>
): Promise<string | null> {
    const { renderedTexts } = await getDocumentReferences(context);
    let text = renderedTexts.get(key);
    if (!text) {
        text = render();
        renderedTexts.set(key, text);
        text.catch(() => renderedTexts.delete(key));
    }
    return text;
}

/** Render a source fragment with the document's non-rendering link definitions. */
export async function renderMarkdownFragment(
    source: string,
    target: HTMLElement,
    context: ReadingModeContext,
    child: MarkdownRenderChild
): Promise<void> {
    markInternalMarkdownFragment(target);
    const { definitions: allDefinitions, isAccepted } = await getDocumentReferences(context);
    // A document can have thousands of definitions, but a fragment only needs its own.
    const used = getUsedLinkDefinitions(allDefinitions, source);
    const definitions = used.length > 0
        ? await joinAcceptedDefinitions(used, isAccepted, context)
        : '';
    const options = createTableOptions(context.config);
    const styled = renderBlockTextStyles(source, options, getEnabledTextStyles(context.config));
    // Document definitions come first, retaining normal first-definition wins
    // behavior even when the fragment contains a later duplicate definition.
    const sourceWithContext = definitions ? `${definitions}\n\n${styled}` : styled;
    await MarkdownRenderer.render(
        context.app as App, keepLeadingRule(sourceWithContext), target, context.sourcePath, child);
    markEscapedBlocks(target, source, options);
    finishStyledFragment(target, context.config);
}

function getDocumentReferences(context: ReadingModeContext): Promise<DocumentReferences> {
    const { fullSource } = context;
    const known = contextReferences.get(context);
    if (known && known.fullSource === fullSource) {
        return known.references;
    }
    const references = readDocumentReferences(context);
    contextReferences.set(context, { fullSource, references });
    return references;
}

async function readDocumentReferences(context: ReadingModeContext): Promise<DocumentReferences> {
    const text = context.fullSource ??
        await readFullSourceText(context.sourcePath, context.app) ??
        context.sectionInfo?.text ?? context.validationLines.join('\n');
    return findDocumentReferences(text, context.config);
}

async function joinAcceptedDefinitions(
    definitions: readonly string[],
    isAccepted: DocumentReferences['isAccepted'],
    context: ReadingModeContext
): Promise<string> {
    const accepted: string[] = [];
    for (const definition of definitions) {
        let isDefinition = isAccepted.get(definition);
        if (!isDefinition) {
            isDefinition = isNonRenderingDefinition(definition, context);
            isAccepted.set(definition, isDefinition);
        }
        if (await isDefinition) {
            accepted.push(definition);
        }
    }
    return accepted.join('\n\n');
}

async function isNonRenderingDefinition(source: string, context: ReadingModeContext): Promise<boolean> {
    const target = document.createElement('div');
    markInternalMarkdownFragment(target);
    const child = new MarkdownRenderChild(target);
    child.load();
    try {
        // The shared parser supplies complete source ranges. The host renderer
        // remains authoritative for its reference grammar: Pandoc-only forms
        // which Obsidian renders as visible text must not leak into fragments.
        await MarkdownRenderer.render(context.app as App, source, target, context.sourcePath, child);
        return target.childElementCount === 0 && !target.textContent?.trim();
    } catch {
        return false;
    } finally {
        child.unload();
    }
}
