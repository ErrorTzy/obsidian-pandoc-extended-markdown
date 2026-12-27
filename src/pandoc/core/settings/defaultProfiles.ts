import { ExportProfile, PandocExportSettings } from '../export/types';
import { BUNDLED_SYNTAX_FILTERS } from '../args/bundledSyntax';

/**
 * 2: the engine for PDF files is chosen for each note. 3: there are presets for all kinds of slides.
 * 4: nothing is downloaded for formulas. 5: the images of a LaTeX file have a folder of their own.
 * `profileUpdates.ts` brings stored presets to it, and lists the presets which a version has added.
 */
export const PRESETS_VERSION = 5;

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
    { extraArgs = [], standalone = true }: { extraArgs?: string[]; standalone?: boolean } = {}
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
    profile('html', 'HTML', 'html', '.html', {
        extraArgs: ['--embed-resources', '--metadata', 'title=${currentFileName}']
    }),
    profile('typst', 'Typst', 'typst', '.typ'),
    profile('pdf', 'PDF', 'pdf', '.pdf', { standalone: false }),
    profile('docx', 'DOCX', 'docx', '.docx', { standalone: false }),
    profile('odt', 'ODT', 'odt', '.odt', { standalone: false }),
    profile('rtf', 'RTF', 'rtf', '.rtf'),
    profile('epub', 'EPUB', 'epub', '.epub', { standalone: false }),
    // In the folder of the output itself, Pandoc would write each image of a note there again, where it is.
    profile('latex', 'LaTeX', 'latex', '.tex', { extraArgs: ['--extract-media=${outputDir}/${outputFileName}-media'] }),
    profile('mediawiki', 'MediaWiki', 'mediawiki', '.mediawiki'),
    profile('rst', 'reStructuredText', 'rst', '.rst'),
    profile('textile', 'Textile', 'textile', '.textile'),
    profile('opml', 'OPML', 'opml', '.opml'),
    profile('bibliography', 'Bibliography', 'bibtex', '.bib', { standalone: false }),
    profile('pptx', 'PPTX', 'pptx', '.pptx', { standalone: false }),
    // Beamer writes the source for LaTeX, unless the name of the file ends with `.pdf`.
    profile('pdf-slides', 'PDF slides', 'beamer', '.pdf', {
        extraArgs: ['-V', 'aspectratio=169', '-o', '${outputDir}/${outputFileName}.pdf'],
        standalone: false
    }),
    profile('web-slides', 'Web slides', 'revealjs', '.html', { extraArgs: ['--embed-resources'] })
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
        debounceMs: 700
    }
};

export function cloneDefaultProfiles(): ExportProfile[] {
    return DEFAULT_EXPORT_PROFILES.map(profile => ({ ...profile }));
}
