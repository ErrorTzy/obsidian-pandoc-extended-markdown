import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { createDocumentLines, createFragmentLines } from '../../../shared/blocks/sourceLines';
import { walkPandocBlocks } from '../../../shared/blocks/blockWalker';
import { DocumentDivs } from '../../../shared/document/documentDivs';
import { DocumentExamples } from '../../../shared/document/documentExamples';
import { findCitations } from '../../../shared/inline/citations';
import { getPandocTableContents } from '../../../shared/tables/types';
import type { PandocBlockContainer, PandocContainerLine } from '../../../shared/blocks/blockWalker';

/** The keys in the citations of a note which are left to Pandoc, each once and in their order. */
export interface CitedKeys {
    /** Those of sources. */
    sources: string[];
    /**
     * Those of fenced divs in a citation with a source, such as `@thm` in `[@thm; @smith]`. The filter
     * of the plugin only knows citations without sources, so that Pandoc looks for these as well.
     */
    mixedLabels: string[];
}

/** `@*` in the property `nocite` stands for all sources. */
export const ALL_SOURCES = '*';

/** Exports know all syntax of the plugin, whatever its settings show in the editor. */
const OPTIONS = createBlockOptions({});

/** `<scheme:…>`, which Pandoc links. */
const AUTOLINK = /<[a-z][a-z\d+.-]{1,31}:[^\s<>]*>/gi;
/** A web address in the text. Before it is what makes it a key, or the address of a link, which is left alone. */
const WEB_ADDRESS = /(@\{?|\]\()?https?:\/\/[^\s<>[\]]*/gi;

/** Reads what a note cites. `nocite` is the property with sources which are listed without a citation. */
export function readCitedKeys(source: string, nocite?: unknown): CitedKeys {
    const lines = source.replace(/^\ufeff/, '').split(/\r\n?|\n/);
    const texts = [
        ...(source.includes('@') ? collectInlineTexts(createDocumentLines(lines)) : []),
        ...[nocite].flat().filter((text): text is string => typeof text === 'string')
    ].filter(text => text.includes('@')).map(withoutAddresses);
    if (texts.length === 0) return { sources: [], mixedLabels: [] };

    const { labels } = DocumentDivs.read(lines, {});
    const examples = DocumentExamples.read(lines.join('\n'), OPTIONS);
    const sources = new Set<string>();
    const mixedLabels = new Set<string>();
    for (const { key, keys } of texts.flatMap(text => findCitations(text, () => true)).flatMap(({ parts }) => parts)) {
        const isReference = keys.every(name => labels.has(name));
        if (key === undefined || isReference || examples.getLabeled(key)) continue;
        (labels.has(key) ? mixedLabels : sources).add(key);
    }
    return { sources: [...sources], mixedLabels: [...mixedLabels] };
}

/**
 * Pandoc links the web addresses of a note, which the format of the note tells it to, so that an `@`
 * in them cites nothing.
 */
function withoutAddresses(text: string): string {
    return text.replace(AUTOLINK, ' ').replace(WEB_ADDRESS, (address: string, before?: string) => before ? address : ' ');
}

function collectInlineTexts(lines: PandocContainerLine[]): string[] {
    const texts: string[] = [];
    const addText = ({ texts: contained }: PandocBlockContainer, start: number, end: number) => {
        texts.push(contained.slice(start, end + 1).join('\n'));
    };
    walkPandocBlocks(lines, OPTIONS, {
        onInlines: addText,
        onHtml: addText,
        onTable: (_container, table) => {
            for (const { source, blocks } of getPandocTableContents(table)) {
                texts.push(...(blocks ? collectInlineTexts(createFragmentLines(source.split('\n'))) : [source]));
            }
        }
    });
    return texts;
}
