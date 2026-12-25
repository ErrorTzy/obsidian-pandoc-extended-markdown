import PANDOC_OPTIONS from '../../metadata/pandoc-options.man.txt';
import { BUNDLED_EXTENSION_DESCRIPTIONS } from './extensionDescriptions';
import { parsePandocManPage } from './manPageOptions';
import type { OptionSpec, PandocOptionCatalog } from '../types';

// These lists and the options are those of Pandoc 3.14.
const INPUT_FORMATS = [
    'asciidoc', 'biblatex', 'bibtex', 'bits', 'commonmark', 'commonmark_x', 'creole', 'csljson', 'csv',
    'djot', 'docbook', 'docx', 'dokuwiki', 'endnotexml', 'epub', 'fb2', 'fodt', 'gfm', 'haddock', 'html',
    'ipynb', 'jats', 'jira', 'json', 'latex', 'man', 'markdown', 'markdown_github', 'markdown_mmd',
    'markdown_phpextra', 'markdown_strict', 'mdoc', 'mediawiki', 'muse', 'native', 'odt', 'opml', 'org',
    'pod', 'pptx', 'ris', 'rst', 'rtf', 't2t', 'textile', 'tikiwiki', 'tsv', 'twiki', 'typst', 'vimwiki',
    'xlsx', 'xml'
];

const OUTPUT_FORMATS = [
    'ansi', 'asciidoc', 'asciidoc_legacy', 'asciidoctor', 'bbcode', 'bbcode_fluxbb', 'bbcode_hubzilla',
    'bbcode_phpbb', 'bbcode_steam', 'bbcode_xenforo', 'beamer', 'biblatex', 'bibtex', 'chunkedhtml',
    'commonmark', 'commonmark_x', 'context', 'csljson', 'djot', 'docbook', 'docbook4', 'docbook5', 'docx',
    'dokuwiki', 'dzslides', 'epub', 'epub2', 'epub3', 'fb2', 'fodt', 'gfm', 'haddock', 'html', 'html4',
    'html5', 'icml', 'ipynb', 'jats', 'jats_archiving', 'jats_articleauthoring', 'jats_publishing', 'jira', 'json',
    'latex', 'man', 'markdown', 'markdown_github', 'markdown_mmd', 'markdown_phpextra', 'markdown_strict',
    'markua', 'mediawiki', 'ms', 'muse', 'native', 'odt', 'opendocument', 'opml', 'org', 'pdf', 'plain',
    'pptx', 'revealjs', 'rst', 'rtf', 's5', 'slideous', 'slidy', 't2t', 'tei', 'texinfo', 'textile', 'typst',
    'vimdoc', 'xml', 'xwiki', 'zimwiki'
];

const HIGHLIGHT_STYLES = [
    'pygments', 'tango', 'espresso', 'zenburn', 'kate', 'monochrome', 'breezedark', 'haddock'
];

/**
 * What the plugin knows about Pandoc without calling it. The options come from
 * `metadata/pandoc-options.man.txt`, the OPTIONS section of `man pandoc | col -b`.
 */
export function createBundledCatalog(): PandocOptionCatalog {
    return {
        options: withHighlightStyles(parsePandocManPage(PANDOC_OPTIONS)),
        inputFormats: INPUT_FORMATS,
        outputFormats: OUTPUT_FORMATS,
        extensionDescriptions: BUNDLED_EXTENSION_DESCRIPTIONS,
        formatExtensions: {}
    };
}

/** Lists the styles for the options which take a `STYLE`, so that they get a dropdown. */
export function withHighlightStyles(options: OptionSpec[], styles = HIGHLIGHT_STYLES): OptionSpec[] {
    return options.map(option => ({
        ...option,
        valueAlternatives: option.valueAlternatives?.map(alternative =>
            alternative.id === 'STYLE' ? { ...alternative, values: styles } : alternative)
    }));
}
