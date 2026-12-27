import type { FileType } from '../export/fileTypes';

/** The categories of “All options”, and two for options which few people need. */
export type OptionCategory =
    | 'document' | 'layout' | 'citations' | 'images' | 'filters' | 'advanced'
    /** Names which Pandoc has replaced. */
    | 'old'
    /** Options which only print something, and make no file. */
    | 'print';

/** An option in words for people who do not know Pandoc. */
export interface OptionInfo {
    category: OptionCategory;
    name: string;
    description: string;
    /** What Pandoc does without the option, as its manual says. A switch without it is off. */
    standard?: string;
    /** Other words which people may look for. */
    words?: string;
    /** The types of files for which the option does something: ids, formats, or `source` for texts. */
    usedFor?: string[];
}

/** Options without an entry are shown with their flag and the text of the manual. */
export const OPTION_INFO: Partial<Record<string, OptionInfo>> = {
    '--from': info('document', 'Read the note as', 'How Pandoc understands the note, with its syntax extensions.', {
        words: 'input markdown reader syntax extensions'
    }),
    '--to': info('document', 'Write as', 'The kind of file, with its extensions.', { words: 'output format writer' }),
    '--output': info('document', 'Save to', 'Folder and name of the file.', {
        words: 'file name destination folder where'
    }),
    '--toc': info('document', 'Table of contents', 'Lists the headings, with links or page numbers.', {
        words: 'contents index outline'
    }),
    '--toc-depth': info('document', 'Table of contents depth', 'How many levels of headings it lists.', {
        standard: '3', words: 'levels headings contents index outline'
    }),
    '--number-sections': info('document', 'Numbered headings', 'Puts 1, 1.1, and so on before the headings.', {
        words: 'chapter numbers sections', usedFor: ['word', 'pdf', 'web', 'epub', 'pdf-slides', 'source']
    }),
    '--defaults': info('advanced', 'File with settings', 'Takes more options from a YAML file.', {
        standard: 'None', words: 'defaults yaml preset option'
    }),
    '--data-dir': info('advanced', 'Pandoc data folder', 'Where Pandoc looks for your templates and styles.', {
        standard: 'Pandoc’s own', words: 'data user directory templates styles'
    }),
    '--template': info('layout', 'Template', 'A file which says what is around your text.', {
        standard: 'Pandoc’s own',
        words: 'layout custom frame',
        usedFor: ['pdf', 'web', 'epub', 'pdf-slides', 'web-slides', 'source', 'odt']
    }),
    '--standalone': info('document', 'Complete document', 'With title and properties, not only the text.', {
        words: 'header footer fragment properties'
    }),
    '--lof': info('document', 'List of figures', 'Lists the captions of all figures.', {
        words: 'images pictures index'
    }),
    '--lot': info('document', 'List of tables', 'Lists the captions of all tables.', { words: 'index' }),
    '--number-offset': info('document', 'Heading number offset', '1 makes the first heading number 2.', {
        standard: 'None', words: 'chapter numbers begin start numbers headings', usedFor: ['word', 'web']
    }),
    '--shift-heading-level-by': info('document', 'Move headings up or down', '-1 makes a second-level heading a main heading.', {
        standard: 'None', words: 'levels outline title promote demote'
    }),
    '--top-level-division': info('document', 'Main headings are', 'Sections, chapters, or parts of a book.', {
        standard: 'Automatic', words: 'book thesis chapters parts', usedFor: ['pdf', 'source']
    }),
    '--file-scope': info('advanced', 'Read files one by one', 'Keeps equal footnotes of several notes apart.', {
        words: 'several files footnotes'
    }),
    '--strip-comments': info('document', 'Remove HTML comments', 'Leaves out text between <!-- and -->.', {
        words: 'hidden notes comments'
    }),
    '--track-changes': info('advanced', 'Tracked changes', 'What happens with tracked changes in a Word file.', {
        standard: 'Accept them', words: 'review comments docx input word files', usedFor: []
    }),
    '--preserve-tabs': info('document', 'Keep tabs in code', 'Else tabs become spaces.', {
        words: 'spaces indentation'
    }),
    '--tab-stop': info('document', 'Width of a tab', 'In spaces.', { standard: '4', words: 'spaces indentation' }),
    '--abbreviations': info('document', 'List of abbreviations', 'No line ends after these, such as “Dr.”.', {
        standard: 'Pandoc’s own', words: 'mr dr space'
    }),
    '--metadata': info('document', 'Property', 'Any property, as if it were in the note.', {
        standard: 'None', words: 'metadata yaml field title author language date document'
    }),
    '--metadata-file': info('document', 'Properties from a file', 'Takes properties from a YAML or JSON file.', {
        standard: 'None', words: 'yaml json metadata'
    }),
    '--typst-input': info('advanced', 'Typst input', 'A value which a Typst file reads.', {
        standard: 'None', words: 'typst parameter value', usedFor: []
    }),
    '--reference-doc': info('layout', 'Look like another file', 'Takes fonts, colors, and margins from a document.', {
        standard: 'Pandoc’s own',
        words: 'style template design theme word docx fonts size margins page paper landscape',
        usedFor: ['word', 'odt', 'powerpoint']
    }),
    '--css': info('layout', 'Style sheet', 'The look of web pages and e-books.', {
        standard: 'None', words: 'look design colors fonts size margins web', usedFor: ['web', 'epub', 'web-slides']
    }),
    '--syntax-highlighting': info('layout', 'Code colors', 'A color theme, or a method.', {
        standard: 'Pygments colors', words: 'highlight programming theme syntax blocks'
    }),
    '--syntax-definition': info('layout', 'Extra code language', 'Colors a language which Pandoc does not know.', {
        standard: 'None', words: 'highlight kate xml language colors another'
    }),
    '--indented-code-classes': info('layout', 'Indented code is', 'The language of code blocks without a name.', {
        standard: 'None', words: 'code blocks class language'
    }),
    '--include-in-header': info('layout', 'Add to the header', 'Lines for the header, for example LaTeX packages.', {
        standard: 'None', words: 'latex preamble packages html head script'
    }),
    '--include-before-body': info('layout', 'Add before the text', 'A file which comes before your text.', {
        standard: 'None', words: 'cover page abstract'
    }),
    '--include-after-body': info('layout', 'Add after the text', 'A file which comes after your text.', {
        standard: 'None', words: 'appendix footer'
    }),
    '--section-divs': info('layout', 'Wrap sections', 'Puts each section of a web page into its own block.', {
        words: 'html section div blocks', usedFor: ['web', 'epub', 'web-slides']
    }),
    '--wrap': info('layout', 'Line breaks', 'Of the source text, not of what you see in Word.', {
        standard: 'Automatic',
        words: 'lines width source wrapping file',
        usedFor: ['web', 'epub', 'web-slides', 'source']
    }),
    '--columns': info('layout', 'Line width', 'Of the source text, in characters.', {
        standard: '72',
        words: 'wrap text length lines characters',
        usedFor: ['web', 'epub', 'web-slides', 'source']
    }),
    '--reference-links': info('layout', 'Links at the end', 'Collects the addresses of links in Markdown.', {
        words: 'markdown reference style collect', usedFor: ['source']
    }),
    '--reference-location': info('layout', 'Footnotes go', 'After each block, after each section, or at the end.', {
        standard: 'To the end', words: 'endnotes position place'
    }),
    '--figure-caption-position': info('layout', 'Figure captions', 'Above or below the figure.', {
        standard: 'Below', words: 'image title position figures'
    }),
    '--table-caption-position': info('layout', 'Table captions', 'Above or below the table.', {
        standard: 'Above', words: 'title position tables'
    }),
    '--markdown-headings': info('layout', 'Markdown headings', 'With # signs, or underlined.', {
        standard: 'With #', words: 'hash underline marks', usedFor: ['source']
    }),
    '--list-tables': info('layout', 'Tables as lists', 'Writes tables as lists in reStructuredText.', {
        words: 'rst restructuredtext', usedFor: ['source']
    }),
    '--html-q-tags': info('layout', 'Quotes as HTML', 'Uses <q> for quotes in web pages.', {
        words: 'quotation elements', usedFor: ['web', 'epub', 'web-slides']
    }),
    '--ascii': info('advanced', 'Only ASCII characters', 'Writes all other characters as codes.', {
        words: 'encoding umlauts entities'
    }),
    '--eol': info('advanced', 'Line endings', 'For Windows, or for macOS and Linux.', {
        standard: 'As on this computer', words: 'windows unix newline'
    }),
    '--title-prefix': info('layout', 'Window title prefix', 'Comes before the title in the tab of the browser.', {
        standard: 'None', words: 'browser tab html start', usedFor: ['web', 'web-slides']
    }),
    '--id-prefix': info('advanced', 'Link target prefix', 'Comes before the names of all link targets.', {
        standard: 'None', words: 'anchor identifier html start all targets'
    }),
    '--email-obfuscation': info('advanced', 'Hide mail addresses', 'Makes them harder to find for spammers.', {
        standard: 'No', words: 'spam mailto', usedFor: ['web', 'epub', 'web-slides']
    }),
    '--incremental': info('layout', 'Lists step by step', 'One more item with each click.', {
        words: 'slides bullets animation presentation show', usedFor: ['powerpoint', 'pdf-slides', 'web-slides']
    }),
    '--slide-level': info('layout', 'New slide at level', 'Headings of this level start a slide.', {
        standard: 'Automatic',
        words: 'slides presentation heading',
        usedFor: ['powerpoint', 'pdf-slides', 'web-slides']
    }),
    '--split-level': info('layout', 'New file at level', 'Headings of this level start a file in an e-book.', {
        standard: '1', words: 'chapters epub heading', usedFor: ['epub']
    }),
    '--chunk-template': info('layout', 'Names of split files', 'A pattern for the files of a split web page.', {
        standard: '%s-%i.html', words: 'chunkedhtml website', usedFor: ['chunkedhtml']
    }),
    '--epub-cover-image': info('images', 'Cover image', 'The picture on the front of an e-book.', {
        standard: 'None', words: 'picture front e-book', usedFor: ['epub']
    }),
    '--epub-title-page': info('layout', 'Title page', 'The first page of an e-book.', {
        standard: 'On', words: 'epub cover books', usedFor: ['epub']
    }),
    '--epub-metadata': info('layout', 'E-book data file', 'Publisher, rights, and others, from an XML file.', {
        standard: 'None', words: 'epub dublin core xml', usedFor: ['epub']
    }),
    '--epub-embed-font': info('layout', 'E-book font', 'A font file which goes into the e-book.', {
        standard: 'None', words: 'epub typeface inside books', usedFor: ['epub']
    }),
    '--epub-subdirectory': info('advanced', 'E-book subfolder', 'The folder inside of the e-book file.', {
        standard: 'EPUB', words: 'epub container inside books', usedFor: ['epub']
    }),
    '--pdf-engine': info('layout', 'PDF program', 'The program which makes the PDF.', {
        standard: 'Automatic', words: 'engine latex typesetting', usedFor: ['pdf', 'pdf-slides']
    }),
    '--pdf-engine-opt': info('advanced', 'PDF program argument', 'Goes to the PDF program as it is.', {
        standard: 'None', words: 'engine latex shell escape', usedFor: ['pdf', 'pdf-slides']
    }),
    '--embed-resources': info('images', 'Everything in one file', 'Images and styles are inside of the file.', {
        words: 'self contained single include images inline mail', usedFor: ['web', 'web-slides']
    }),
    '--link-images': info('images', 'Link images', 'LibreOffice files only link to their images.', {
        words: 'odt embed libreoffice files', usedFor: ['odt']
    }),
    '--extract-media': info('images', 'Copy the images to', 'Else they stay where they are.', {
        standard: 'Nowhere', words: 'pictures assets attachments save'
    }),
    '--resource-path': info('images', 'Image folders', 'Where Pandoc looks for images.', {
        standard: 'Folder of the note', words: 'pictures attachments missing search images'
    }),
    '--default-image-extension': info('images', 'Image extension', 'For images whose names have none.', {
        standard: 'None', words: 'pictures file type images without one'
    }),
    '--dpi': info('images', 'Pixels per inch', 'Turns the pixels of an image into its printed size.', {
        standard: '96', words: 'size resolution pictures'
    }),
    '--request-header': info('advanced', 'Download header', 'Is sent when Pandoc downloads an image.', {
        standard: 'None', words: 'http authorization user agent downloads'
    }),
    '--no-check-certificate': info('advanced', 'Skip certificate check', 'Downloads also from pages which are not safe.', {
        words: 'https ssl insecure certificates'
    }),
    '--citeproc': info('citations', 'Format citations', 'Turns citations into text, and adds the references.', {
        words: 'references bibliography list'
    }),
    '--bibliography': info('citations', 'Sources file', 'The list of sources which citations refer to.', {
        standard: 'From the note', words: 'zotero bibtex references reference list literature'
    }),
    '--csl': info('citations', 'Citation style', 'How citations and references look, such as APA.', {
        standard: 'Chicago', words: 'references list apa mla chicago harvard journal zotero'
    }),
    '--citation-abbreviations': info('citations', 'Journal abbreviations', 'Short names of journals, from a JSON file.', {
        standard: 'None', words: 'abbreviations json short names journals'
    }),
    '--natbib': info('citations', 'Citations with natbib', 'Leaves them to LaTeX.', {
        words: 'latex through', usedFor: ['pdf', 'pdf-slides', 'source']
    }),
    '--biblatex': info('citations', 'Citations with BibLaTeX', 'Leaves them to LaTeX.', {
        words: 'latex through', usedFor: ['pdf', 'pdf-slides', 'source']
    }),
    '--filter': info('filters', 'Filter program', 'A program which changes the text before it is written.', {
        standard: 'None', words: 'script plugin json python'
    }),
    '--lua-filter': info('filters', 'Lua filter', 'A script which changes the text before it is written.', {
        standard: 'None', words: 'script plugin extension'
    }),
    '--math-method': info('layout', 'Formulas in web pages', 'How a browser shows formulas.', {
        standard: 'MathML', words: 'equations math latex mathjax katex', usedFor: ['web', 'epub', 'web-slides']
    }),
    '--variable': info('layout', 'Template variable', 'Any variable which the template knows.', {
        standard: 'None', words: 'layout latex setting font size margin page paper landscape'
    }),
    '--variable-json': info('layout', 'Template variable, as JSON', 'A list, a table, or a yes or no for the template.', {
        standard: 'None', words: 'json variable structured list or table'
    }),
    '--ipynb-output': info('advanced', 'Jupyter output cells', 'All, none, or the best for this file type.', {
        standard: 'The best', words: 'python notebook notebooks', usedFor: []
    }),
    '--sandbox': info('advanced', 'Block other files', 'Pandoc only reads the files which you name.', {
        words: 'security safe access'
    }),
    '--fail-if-warnings': info('advanced', 'Stop at warnings', 'A warning counts as a failure.', {
        words: 'error strict'
    }),
    '--log': info('advanced', 'Save messages to', 'A file with all messages, for searching errors.', {
        standard: 'Nowhere', words: 'debug errors file'
    }),
    '--verbose': info('advanced', 'Show all messages', 'Also those which are not warnings.', { words: 'debug' }),
    '--quiet': info('advanced', 'Hide warnings', 'Pandoc only reports failures.', { words: 'silent' }),
    '--trace': info('advanced', 'Show progress', 'Says which part of the note is read.', {
        words: 'debug parser reading'
    }),
    '--self-contained': info('old', 'Self-contained', 'Now: Everything in one file.', { words: 'everything one file' }),
    '--no-highlight': info('old', 'No code colors', 'Now: Code colors.'),
    '--highlight-style': info('old', 'Highlight style', 'Now: Code colors.', {
        standard: 'None', words: 'colors code blocks'
    }),
    '--listings': info('old', 'LaTeX listings', 'Now: Code colors.', { words: 'code through' }),
    '--base-header-level': info('old', 'First heading level', 'Now: Move headings up or down.', { standard: 'None' }),
    '--epub-chapter-level': info('old', 'E-book chapter level', 'Now: New file at level.', {
        standard: 'None', words: 'new file heading'
    }),
    '--mathjax': info('old', 'MathJax', 'Now: Formulas in web pages.', { words: 'formulas' }),
    '--mathml': info('old', 'MathML', 'Now: Formulas in web pages.', { words: 'formulas as' }),
    '--webtex': info('old', 'WebTeX', 'Now: Formulas in web pages.', { words: 'formulas as images' }),
    '--katex': info('old', 'KaTeX', 'Now: Formulas in web pages.', { words: 'formulas' }),
    '--gladtex': info('old', 'GladTeX', 'Now: Formulas in web pages.', { words: 'formulas' }),
    '--bash-completion': info('old', 'Bash completion', 'Now: Shell completion.'),
    '--completion': info('print', 'Shell completion', 'Prints a script for the command line.', { standard: 'None' }),
    '--list-input-formats': info('print', 'List input formats', 'Prints them, and makes no file.'),
    '--list-output-formats': info('print', 'List output formats', 'Prints them, and makes no file.'),
    '--list-extensions': info('print', 'List extensions', 'Prints them, and makes no file.', { words: 'format' }),
    '--list-highlight-languages': info('print', 'List code languages', 'Prints them, and makes no file.'),
    '--list-highlight-styles': info('print', 'List code themes', 'Prints them, and makes no file.'),
    '--print-default-template': info('print', 'Print a template', 'The built-in one for a file type.', {
        standard: 'None', words: 'show default'
    }),
    '--print-default-data-file': info('print', 'Print a data file', 'One of the files inside of Pandoc.', {
        standard: 'None', words: 'show built'
    }),
    '--print-highlight-style': info('print', 'Print a code theme', 'As a start for a theme of your own.', {
        standard: 'None', words: 'show'
    }),
    '--dump-args': info('print', 'Print the arguments', 'Shows what Pandoc got, and makes no file.', { words: 'show' }),
    '--ignore-args': info('print', 'Ignore arguments', 'For scripts around Pandoc.'),
    '--version': info('print', 'Version', 'Prints it, and makes no file.'),
    '--help': info('print', 'Help', 'Prints it, and makes no file.')
};

const SOURCE_TILE = 'more';
const DOCUMENT_TYPES = ['odt', 'rtf', 'epub'];

/** Whether the option does something for a type of file. */
export function isUsedFor(usedFor: string[] | undefined, { id, tile, formats }: FileType): boolean {
    const isSource = tile === SOURCE_TILE && !DOCUMENT_TYPES.includes(id);
    return !usedFor || usedFor.some(name => name === id || formats.includes(name) || (isSource && name === 'source'));
}

function info(
    category: OptionCategory,
    name: string,
    description: string,
    settings: Pick<OptionInfo, 'standard' | 'words' | 'usedFor'> = {}
): OptionInfo {
    return { category, name, description, ...settings };
}
