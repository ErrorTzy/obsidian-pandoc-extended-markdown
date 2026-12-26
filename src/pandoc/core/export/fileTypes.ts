import { parsePandocFormatValue } from '../catalog/formatExtensions';
import type { SimpleControlId } from '../options/simpleControls';

/** The tiles of the export dialog. “More” stands for all other types. */
export type FileTypeTile = 'word' | 'pdf' | 'web' | 'slides' | 'more';

/** A kind of file as people know it. Its presets are found by the format which they write. */
export interface FileType {
    id: string;
    tile: FileTypeTile;
    name: string;
    description?: string;
    /** The heading above it in the menu of “More”. */
    group?: string;
    /** The name of an icon of Obsidian. */
    icon: string;
    formats: string[];
    /** The preset which comes with the plugin. */
    builtInId?: string;
    /** What “Simple” offers, from top to bottom. */
    controls: SimpleControlId[];
}

/** What tells the type of a preset. */
export interface FileTypeSource {
    id: string;
    type: 'pandoc' | 'custom';
    to: string;
    /** The extension of the file which the preset writes. */
    extension: string;
}

const MARKDOWN_FORMATS = [
    'commonmark_x', 'commonmark', 'gfm', 'markdown', 'markdown_strict', 'markdown_mmd', 'markdown_phpextra',
    'markdown_github', 'markua'
];
const MARKDOWN_CONTROLS: SimpleControlId[] = ['properties', 'media', 'lines', 'toc'];
const SOURCE_CONTROLS: SimpleControlId[] = ['complete', 'media', 'lines', 'toc', 'numbers'];

/** Built-in types, in the order of the tiles and of the menu. */
export const FILE_TYPES: FileType[] = [
    {
        id: 'word', tile: 'word', name: 'Word', description: 'To edit further', icon: 'file-text',
        formats: ['docx'], builtInId: 'docx', controls: ['wordLook', 'title', 'toc', 'numbers']
    },
    {
        id: 'pdf', tile: 'pdf', name: 'PDF', description: 'To print or send', icon: 'file-type',
        formats: ['pdf'], builtInId: 'pdf', controls: ['paper', 'margins', 'textSize', 'toc', 'numbers']
    },
    {
        id: 'web', tile: 'web', name: 'Web page', description: 'One file for any browser', icon: 'globe',
        formats: ['html', 'html5', 'html4'], builtInId: 'html',
        controls: ['oneFile', 'styleSheet', 'title', 'toc', 'numbers']
    },
    {
        id: 'powerpoint', tile: 'slides', name: 'PowerPoint', icon: 'presentation',
        description: 'Keynote and Google Slides open it too.',
        formats: ['pptx'], builtInId: 'pptx', controls: ['slidesLook', 'newSlide', 'tocSlide', 'steps']
    },
    {
        id: 'pdf-slides', tile: 'slides', name: 'PDF slides', icon: 'presentation',
        description: 'Looks the same everywhere. Made with LaTeX Beamer.',
        formats: ['beamer'], builtInId: 'pdf-slides',
        controls: ['beamerTheme', 'shape', 'newSlide', 'tocSlide', 'steps']
    },
    {
        id: 'web-slides', tile: 'slides', name: 'Web slides', icon: 'presentation',
        description: 'Shown in a browser. Made with reveal.js.',
        formats: ['revealjs'], builtInId: 'web-slides',
        controls: ['revealTheme', 'transition', 'offline', 'newSlide', 'tocSlide', 'steps']
    },
    moreType('odt', 'LibreOffice', 'Documents', ['odt'], ['odtLook', 'title', 'toc']),
    moreType('rtf', 'Rich text', 'Documents', ['rtf'], ['complete', 'toc']),
    moreType('epub', 'E-book', 'Documents', ['epub', 'epub3', 'epub2'], ['styleSheet', 'title', 'cover', 'numbers']),
    moreType('markdown', 'Markdown', 'Text', MARKDOWN_FORMATS, MARKDOWN_CONTROLS),
    moreType('markdown-hugo', 'Markdown for Hugo', 'Text', MARKDOWN_FORMATS, MARKDOWN_CONTROLS),
    moreType('textbundle', 'TextBundle', 'Text', MARKDOWN_FORMATS, MARKDOWN_CONTROLS),
    moreType('latex', 'LaTeX', 'For typesetting', ['latex'], SOURCE_CONTROLS),
    moreType('typst', 'Typst', 'For typesetting', ['typst'], SOURCE_CONTROLS),
    moreType('mediawiki', 'MediaWiki', 'Wikis and other tools', ['mediawiki'], ['media']),
    moreType('rst', 'reStructuredText', 'Wikis and other tools', ['rst'], SOURCE_CONTROLS),
    moreType('textile', 'Textile', 'Wikis and other tools', ['textile'], ['media']),
    moreType('opml', 'Outline (OPML)', 'Wikis and other tools', ['opml'], ['lines']),
    moreType(
        'bibliography', 'Bibliography (BibTeX)', 'Wikis and other tools', ['bibtex', 'biblatex', 'csljson'], []
    )
];

const CUSTOM_TYPE: FileType = {
    id: 'custom', tile: 'more', name: 'Your command', group: 'Your commands', icon: 'terminal', formats: [], controls: []
};

/** With `-o file.pdf`, these are typeset by LaTeX like the format `pdf`. */
const PDF_SOURCE_FORMATS = ['latex'];

const ALWAYS_COMPLETE_TYPES = ['word', 'pdf', 'powerpoint', 'pdf-slides', 'odt', 'epub'];

/** The type of a preset, also of one which writes a format without a built-in preset. */
export function fileTypeOf({ id, type, to, extension }: FileTypeSource): FileType {
    if (type === 'custom') return CUSTOM_TYPE;
    const format = parsePandocFormatValue(to).baseFormat.toLowerCase();
    if (extension.toLowerCase() === '.pdf' && PDF_SOURCE_FORMATS.includes(format)) return findFileType('pdf')!;

    const candidates = FILE_TYPES.filter(({ formats }) => formats.includes(format));
    return candidates.find(({ builtInId }) => builtInId === id) ?? candidates[0] ?? {
        id: `format-${format}`,
        tile: 'more',
        name: format || 'Other',
        group: 'Other formats',
        icon: 'file-code',
        formats: [format],
        controls: []
    };
}

/** Whether Pandoc always writes a complete document of this type, as its manual says for `--standalone`. */
export function isAlwaysComplete({ id }: FileType): boolean {
    return ALWAYS_COMPLETE_TYPES.includes(id);
}

export function findFileType(id: string): FileType | undefined {
    return FILE_TYPES.find(type => type.id === id);
}

/** The types by the heading above them in lists of all types. `others` are types without a built-in preset. */
export function groupFileTypes(others: FileType[] = []): Array<{ name: string; types: FileType[] }> {
    const groups = new Map<string, FileType[]>();
    for (const type of new Map([...FILE_TYPES, ...others].map(item => [item.id, item])).values()) {
        const name = type.group ?? (type.tile === 'slides' ? 'Slides' : 'Documents');
        groups.set(name, [...(groups.get(name) ?? []), type]);
    }
    return [...groups].map(([name, types]) => ({ name, types }));
}

export function fileTypesOfTile(tile: FileTypeTile): FileType[] {
    return FILE_TYPES.filter(type => type.tile === tile);
}

function moreType(
    id: string,
    name: string,
    group: string,
    formats: string[],
    controls: SimpleControlId[]
): FileType {
    const icon = id === 'epub' ? 'book-open' : group === 'Documents' ? 'file-text' : 'file-code';
    return { id, tile: 'more', name, group, icon, formats, builtInId: id, controls };
}
