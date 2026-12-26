import { ExportProfile, PandocExportSettings } from '../export/types';
import { BUNDLED_SYNTAX_FILTERS } from '../args/bundledSyntax';

/**
 * 2: the engine for PDF files is chosen for each note. 3: there are presets for all kinds of slides.
 * 4: nothing is downloaded for formulas.
 */
const PRESETS_VERSION = 4;

/** The folders of images which a note can have. */
export const COMMON_RESOURCE_PATHS = [
    '${currentDir}',
    '${attachmentFolderPath}',
    '${vaultDir}',
    '${embedDirs}'
];

function profile(
    id: string,
    name: string,
    to: string,
    extension: string,
    extraArgs: string[] = [],
    standalone = true
): ExportProfile {
    return {
        id,
        name,
        type: 'pandoc',
        to,
        extension,
        standalone,
        resourcePaths: COMMON_RESOURCE_PATHS,
        luaFilters: BUNDLED_SYNTAX_FILTERS,
        extraArgs
    };
}

export const DEFAULT_EXPORT_PROFILES: ExportProfile[] = [
    profile('markdown', 'Markdown', 'commonmark_x-attributes', '.md'),
    profile('markdown-hugo', 'Markdown Hugo', 'commonmark_x-attributes', '.md'),
    profile('html', 'HTML', 'html', '.html', [
        '--embed-resources',
        '--metadata',
        'title=${currentFileName}'
    ]),
    profile('textbundle', 'TextBundle', 'commonmark_x-attributes', '.md', [
        '-V',
        'media_dir=${outputDir}/${outputFileName}.textbundle/assets',
        '-o',
        '${outputDir}/${outputFileName}.textbundle/text.md'
    ]),
    profile('typst', 'Typst', 'typst', '.typ'),
    profile('pdf', 'PDF', 'pdf', '.pdf', [], false),
    profile('docx', 'DOCX', 'docx', '.docx', [], false),
    profile('odt', 'ODT', 'odt', '.odt', [], false),
    profile('rtf', 'RTF', 'rtf', '.rtf'),
    profile('epub', 'EPUB', 'epub', '.epub', [], false),
    profile('latex', 'LaTeX', 'latex', '.tex', ['--extract-media=${outputDir}']),
    profile('mediawiki', 'MediaWiki', 'mediawiki', '.mediawiki'),
    profile('rst', 'reStructuredText', 'rst', '.rst'),
    profile('textile', 'Textile', 'textile', '.textile'),
    profile('opml', 'OPML', 'opml', '.opml'),
    profile('bibliography', 'Bibliography', 'bibtex', '.bib', [], false),
    profile('pptx', 'PPTX', 'pptx', '.pptx', [], false),
    // Beamer writes the source for LaTeX, unless the name of the file ends with `.pdf`.
    profile('pdf-slides', 'PDF slides', 'beamer', '.pdf', [
        '-V',
        'aspectratio=169',
        '-o',
        '${outputDir}/${outputFileName}.pdf'
    ], false),
    profile('web-slides', 'Web slides', 'revealjs', '.html', ['--embed-resources'])
];

export const DEFAULT_PANDOC_EXPORT_SETTINGS: PandocExportSettings = {
    enabled: false,
    pandocPath: '',
    defaultOutputFolderMode: 'current',
    customOutputFolder: '',
    env: {},
    profiles: DEFAULT_EXPORT_PROFILES,
    lastProfileIds: {},
    showOverwriteConfirmation: true,
    afterExport: 'open',
    suggestRuntimeEnvVariables: false,
    pdfFonts: {},
    citations: { bibliography: '', style: '', styleFiles: [] },
    presetsVersion: PRESETS_VERSION,
    preview: {
        debounceMs: 700,
        odtAddon: {
            enabled: false,
            status: 'not-installed'
        }
    }
};

export function cloneDefaultProfiles(): ExportProfile[] {
    return DEFAULT_EXPORT_PROFILES.map(profile => ({ ...profile }));
}
