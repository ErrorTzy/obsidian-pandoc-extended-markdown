import { parsePandocFormatValue } from '../catalog/formatExtensions';
import { extname, joinPath } from '../utils/pathUtils';
import { ODT_PREVIEW } from './odtPreview';
import { SLIDE_LIST_CSS, SLIDE_LIST_NOTICE } from './slideList';
import type { PandocPreviewArtifact, PandocPreviewFormat, PandocPreviewRendererId } from './types';

const PDF_PREVIEW = createFormat('pdf', ['pdf'], ['.pdf']);
const UNSUPPORTED_PREVIEW = createFormat('unsupported', [], []);

/** Pandoc writes an archive of pages if the output file has an extension, and else a folder. */
const CHUNKED_HTML_PREVIEW = createFormat('chunkedhtml', ['chunkedhtml'], [], outputPath => extname(outputPath) ? {
    filePath: outputPath,
    notice: 'All pages, one below the other. A browser shows them one at a time.'
} : {
    rendererId: 'html',
    filePath: joinPath(outputPath, 'index.html'),
    notice: 'This is index.html, the first page.'
});

const REVEAL_PREVIEW = createFormat('html', ['revealjs'], [], outputPath => ({
    filePath: outputPath,
    notice: SLIDE_LIST_NOTICE,
    css: SLIDE_LIST_CSS
}));

const HTML_PREVIEW = createFormat(
    'html',
    ['html', 'html4', 'html5', 's5', 'slidy', 'slideous', 'dzslides'],
    ['.html']
);

const TEXT_PREVIEW = createFormat('text', [
    'ansi', 'asciidoc', 'asciidoc_legacy', 'asciidoctor', 'bbcode', 'bbcode_fluxbb', 'bbcode_hubzilla',
    'bbcode_phpbb', 'bbcode_steam', 'bbcode_xenforo', 'beamer', 'biblatex', 'bibtex', 'commonmark',
    'commonmark_x', 'context', 'csljson', 'djot', 'docbook', 'docbook4', 'docbook5', 'dokuwiki', 'fb2',
    'fodt', 'gfm', 'haddock', 'icml', 'ipynb', 'jats', 'jats_archiving', 'jats_articleauthoring',
    'jats_publishing', 'jira', 'json', 'latex', 'man', 'markdown', 'markdown_github', 'markdown_mmd',
    'markdown_phpextra', 'markdown_strict', 'markua', 'mediawiki', 'ms', 'muse', 'native', 'opendocument',
    'opml', 'org', 'plain', 'rst', 'rtf', 't2t', 'tei', 'texinfo', 'textile', 'typst', 'vimdoc', 'xml',
    'xwiki', 'zimwiki'
], [
    '.adoc', '.ansi', '.asciidoc', '.bbcode', '.bib', '.dj', '.djot', '.dokuwiki', '.fb2', '.fodt',
    '.haddock', '.icml', '.ipynb', '.jira', '.json', '.man', '.markdown', '.md', '.mediawiki', '.ms',
    '.muse', '.native', '.opml', '.org', '.rst', '.rtf', '.tei', '.tex', '.texi', '.textile', '.txt',
    '.typ', '.vim', '.xml', '.xwiki', '.zimwiki'
]);

const PREVIEW_FORMATS = [
    PDF_PREVIEW,
    ODT_PREVIEW,
    CHUNKED_HTML_PREVIEW,
    REVEAL_PREVIEW,
    HTML_PREVIEW,
    TEXT_PREVIEW,
    createFormat('docx', ['docx'], ['.docx']),
    createFormat('epub', ['epub', 'epub2', 'epub3'], ['.epub']),
    createFormat('pptx', ['pptx'], ['.pptx'])
];

/** Finds out how to show a file which Pandoc writes with `-t to`. */
export function selectPreviewFormat(to: string, extension: string): PandocPreviewFormat {
    const format = parsePandocFormatValue(to).baseFormat.toLowerCase();
    const fileExtension = extension.toLowerCase();
    // Pandoc makes a PDF of any format if the output file ends in .pdf.
    if (fileExtension === '.pdf') return PDF_PREVIEW;

    return PREVIEW_FORMATS.find(({ formats }) => formats.includes(format)) ??
        PREVIEW_FORMATS.find(({ extensions }) => extensions.includes(fileExtension)) ??
        UNSUPPORTED_PREVIEW;
}

/** What `describeFile` says about a file. It names a renderer if it is not the one of the format. */
type ArtifactDescription = Omit<PandocPreviewArtifact, 'rendererId'> & Partial<Pick<PandocPreviewArtifact, 'rendererId'>>;

/** A format whose output file one renderer can show as it is, unless `describeFile` says more. */
function createFormat(
    rendererId: PandocPreviewRendererId,
    formats: string[],
    extensions: string[],
    describeFile = (outputPath: string): ArtifactDescription => ({ filePath: outputPath })
): PandocPreviewFormat {
    return {
        formats,
        extensions,
        stages: [{
            createArtifact: async ({ outputPath }) => ({ rendererId, ...describeFile(outputPath) })
        }]
    };
}
