import type { SimpleChoice } from './simpleControls';

/** A variable of the templates, or a property, which many people need. It is listed like an option. */
export interface KnownVariable {
    option: '--variable' | '--metadata';
    /** With `geometry:margin`, Pandoc sets the option `margin` of the LaTeX package `geometry`. */
    variable: string;
    name: string;
    description: string;
    /** What Pandoc does without it, if its manual says so. */
    standard?: string;
    words: string;
    /** As in `OptionInfo`. */
    usedFor?: string[];
    values?: string[];
}

const LATEX = ['pdf', 'pdf-slides'];

export const KNOWN_VARIABLES: KnownVariable[] = [
    variable('linestretch', 'Line spacing', '1.5 is one and a half lines.', 'line height double spaced distance', ['pdf', 'web']),
    variable('geometry:margin', 'Page margins', 'The same on all sides, such as 2.5cm.', 'border edge space page width', ['pdf']),
    variable('papersize', 'Paper size', 'The size of the page.', 'page a4 letter', ['pdf'], ['a4', 'a5', 'b5', 'letter', 'legal']),
    variable('fontsize', 'Text size', '10, 11, or 12 points.', 'font size small large', LATEX, ['10pt', '11pt', '12pt']),
    variable('mainfont', 'Font of the text', 'The name of an installed font.', 'typeface family', LATEX),
    variable('CJKmainfont', 'East Asian font', 'The name of an installed font. Else it is chosen automatically.', 'typeface characters asian chinese japanese korean', LATEX),
    variable('classoption', 'Page layout options', 'For example twocolumn, landscape, or twoside.', 'columns two landscape double sided orientation', ['pdf']),
    variable('documentclass', 'Kind of document', 'A report and a book have chapters.', 'book article class', ['pdf'], ['article', 'report', 'book']),
    variable('colorlinks', 'Colored links', 'Without it, links look like the text.', 'color links hyperref', ['pdf'], ['true', 'false']),
    variable('theme', 'Theme of the slides', 'A theme of Beamer or reveal.js.', 'slides look design', ['pdf-slides', 'web-slides']),
    {
        ...variable('aspectratio', 'Shape of the slides', 'How wide they are.', 'slides wide 16:9 4:3', ['pdf-slides'], ['169', '1610', '43']),
        standard: '4:3'
    },
    variable('transition', 'Change of slides', 'How the next slide comes in.', 'slides animation', ['web-slides'], ['none', 'fade', 'slide', 'convex', 'concave', 'zoom']),
    property('lang', 'Language of the text', 'Sets hyphenation, and words such as “Contents”. For example en-GB.', 'locale translation hyphenation german chinese'),
    { ...property('title', 'Title', 'Shown at the top, and in the properties of the file.', 'heading name'), standard: 'From the note' },
    { ...property('author', 'Author', 'Shown below the title.', 'name writer person'), standard: 'From the note' },
    { ...property('date', 'Date', 'Shown below the title.', 'day today title page'), standard: 'From the note' },
    {
        ...property('link-citations', 'Links in citations', 'A click on a citation leads to its source.', 'links cite', ['true', 'false']),
        standard: 'No'
    }
];

const YES_NO = { true: 'Yes', false: 'No' };
const POSITIONS = { above: 'Above', below: 'Below' };

/** Readable texts for values of Pandoc, by the option or the variable. Other values stay as they are. */
const VALUE_TEXTS: Partial<Record<string, Record<string, string>>> = {
    '--reference-location': { block: 'After each block', section: 'After each section', document: 'To the end' },
    '--wrap': { auto: 'Automatic', none: 'One long line', preserve: 'As in the note' },
    '--track-changes': { accept: 'Accept them', reject: 'Reject them', all: 'Keep them' },
    '--top-level-division': { default: 'Automatic', section: 'Sections', chapter: 'Chapters', part: 'Parts' },
    '--figure-caption-position': POSITIONS,
    '--table-caption-position': POSITIONS,
    '--markdown-headings': { atx: 'With #', setext: 'Underlined' },
    '--email-obfuscation': { none: 'No', javascript: 'With a script', references: 'As codes' },
    '--ipynb-output': { all: 'All', none: 'None', best: 'The best' },
    '--eol': { native: 'As on this computer', lf: 'macOS and Linux', crlf: 'Windows' },
    '--syntax-highlighting': { default: 'Chosen by Pandoc', none: 'No colors', idiomatic: 'Chosen by the file type' },
    '--math-method': {
        mathml: 'MathML', mathjax: 'MathJax', katex: 'KaTeX', webtex: 'WebTeX', gladtex: 'GladTeX', plain: 'Plain text'
    },
    papersize: { a4: 'A4', a5: 'A5', b5: 'B5', letter: 'US Letter', legal: 'US Legal' },
    documentclass: { article: 'Article', report: 'Report', book: 'Book' },
    colorlinks: YES_NO,
    'link-citations': YES_NO,
    aspectratio: { 169: '16:9', 1610: '16:10', 43: '4:3' }
};

/** The text for a value of an option or a variable. */
export function valueText(name: string, value: string): string {
    return VALUE_TEXTS[name]?.[value] ?? value;
}

export function valueChoices(name: string, values: string[]): Array<Pick<SimpleChoice, 'id' | 'text'>> {
    return values.map(value => ({ id: value, text: valueText(name, value) }));
}

function variable(
    name: string,
    readableName: string,
    description: string,
    words: string,
    usedFor: string[],
    values?: string[]
): KnownVariable {
    return { option: '--variable', variable: name, name: readableName, description, words, usedFor, values };
}

function property(
    name: string,
    readableName: string,
    description: string,
    words: string,
    values?: string[]
): KnownVariable {
    return { option: '--metadata', variable: name, name: readableName, description, words, values };
}
