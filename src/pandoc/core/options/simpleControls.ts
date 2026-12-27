export type SimpleControlId =
    | 'wordLook' | 'odtLook' | 'slidesLook' | 'styleSheet' | 'title' | 'toc' | 'tocSlide' | 'numbers'
    | 'paper' | 'margins' | 'textSize' | 'oneFile' | 'offline' | 'newSlide' | 'steps' | 'beamerTheme'
    | 'shape' | 'revealTheme' | 'transition' | 'cover' | 'properties' | 'complete' | 'media' | 'lines';

export interface SimpleChoice {
    id: string;
    text: string;
    /** The value of the option, or nothing if this is what Pandoc does without the option. */
    value?: string;
    /** Other values which mean the same. */
    alsoValues?: string[];
}

/** A control of “Simple”. It stands for the rows of one option, or of one variable of it. */
export interface SimpleControl {
    label: string;
    description?: string;
    /** The long name of the option. */
    option: string;
    /** The variable or property, if the option is `--variable` or `--metadata`. */
    name?: string;
    kind: 'toggle' | 'choice' | 'file';
    choices: SimpleChoice[];
    /** What the choice of a file is called. Only for the kind `file`. */
    fileChoice?: string;
    /** Whether the chosen file is shown as “Like …”. */
    isExample?: boolean;
    /** Options which also switch the control on, such as an old name. */
    impliedBy?: string[];
    /** Other values of the option which decide the same, so that the control cannot show them. */
    conflicts?: RegExp;
    /** Pandoc only does it in a complete document. */
    needsStandalone?: boolean;
}

const OFF: SimpleChoice = { id: 'off', text: 'Off' };
const TOC = toggle('Table of contents', '--toc', undefined, { needsStandalone: true });
/** Options of the package `geometry` which set a margin. */
const MARGIN_OPTIONS = /^geometry:(?!margin=[^,]*$)(?:.*,)?\s*(?:[hv]?margin|left|right|top|bottom|inner|outer|(?:text|total)?(?:width|height)|text|body|total|scale|[hv]scale|includehead.*)\s*=|^margin-(?:left|right|top|bottom)[:=]/;

/** Nothing is offered here which the file type does not do: each one was tried with Pandoc 3.14. */
export const SIMPLE_CONTROLS: Record<SimpleControlId, SimpleControl> = {
    wordLook: look('--reference-doc', 'Like another Word file…', 'Fonts, colors, and margins'),
    odtLook: look('--reference-doc', 'Like another LibreOffice file…', 'Fonts, colors, and margins'),
    slidesLook: look('--reference-doc', 'Like another PowerPoint file…', 'Colors, fonts, and layouts'),
    styleSheet: look('--css', 'Choose a style sheet…', 'Fonts and colors from a CSS file'),
    cover: {
        label: 'Cover image', option: '--epub-cover-image', kind: 'file', fileChoice: 'Choose an image…',
        choices: [{ id: 'none', text: 'None' }]
    },
    title: choice('Title', '--metadata', 'title', [
        { id: 'properties', text: 'From the properties' },
        { id: 'note', text: 'Name of the note', value: '${currentFileName}' },
        { id: 'none', text: 'No title', value: '' }
    ]),
    toc: TOC,
    tocSlide: { ...TOC, description: 'As the second slide' },
    numbers: toggle('Numbered headings', '--number-sections'),
    paper: choice('Paper size', '--variable', 'papersize', [
        { id: 'automatic', text: 'Automatic' },
        { id: 'a4', text: 'A4', value: 'a4', alsoValues: ['a4paper'] },
        { id: 'letter', text: 'US Letter', value: 'letter', alsoValues: ['letterpaper'] },
        { id: 'a5', text: 'A5', value: 'a5', alsoValues: ['a5paper'] }
    ]),
    margins: {
        ...choice('Margins', '--variable', 'geometry:margin', [
            { id: 'narrow', text: 'Narrow (1.5 cm)', value: '1.5cm' },
            { id: 'medium', text: 'Medium (2.5 cm)', value: '2.5cm' },
            { id: 'standard', text: 'Standard' }
        ]),
        conflicts: MARGIN_OPTIONS
    },
    textSize: choice('Text size', '--variable', 'fontsize', [
        { id: 'standard', text: 'Standard' },
        { id: '10', text: 'Small (10 pt)', value: '10pt' },
        { id: '11', text: 'Medium (11 pt)', value: '11pt' },
        { id: '12', text: 'Large (12 pt)', value: '12pt' }
    ]),
    oneFile: {
        ...toggle('Everything in one file', '--embed-resources', 'Images are inside of the file, so you can mail it'),
        impliedBy: ['--self-contained']
    },
    offline: {
        ...toggle('Everything in one file', '--embed-resources', 'Works without internet, so you can mail it'),
        impliedBy: ['--self-contained']
    },
    newSlide: choice('New slide at', '--slide-level', undefined, [
        { id: 'automatic', text: 'Automatic' },
        { id: '1', text: 'Main headings', value: '1' },
        { id: '2', text: 'Second-level headings', value: '2' }
    ]),
    steps: toggle('Show lists step by step', '--incremental', 'One more item with each click'),
    beamerTheme: choice('Theme', '--variable', 'theme', [
        { id: 'plain', text: 'Plain', alsoValues: ['default'] },
        ...sameNames(['metropolis', 'Madrid', 'Berlin'])
    ]),
    shape: choice('Shape', '--variable', 'aspectratio', [
        { id: 'wide', text: 'Wide (16:9)', value: '169' },
        { id: 'classic', text: 'Classic (4:3)', alsoValues: ['43'] }
    ]),
    revealTheme: choice('Theme', '--variable', 'theme', [
        { id: 'black', text: 'Black', alsoValues: ['black'] },
        ...sameNames(['white', 'beige', 'serif', 'night', 'solarized', 'moon'])
    ]),
    transition: {
        ...choice('Change of slides', '--variable', 'transition', [
            { id: 'standard', text: 'Standard' },
            { id: 'slide', text: 'Slide', value: 'slide' },
            { id: 'fade', text: 'Fade', value: 'fade' },
            { id: 'convex', text: 'Turn', value: 'convex' },
            { id: 'zoom', text: 'Zoom', value: 'zoom' },
            { id: 'none', text: 'None', value: 'none' }
        ]),
        description: 'How the next slide comes in'
    },
    properties: toggle('Keep the properties of the note', '--standalone', 'Title, author, and others, at the top'),
    complete: toggle('Complete document', '--standalone', 'With title and author, not only the text'),
    media: {
        ...toggle('Copy the images next to the file', '--extract-media'),
        // In the folder of the output itself, Pandoc would write the images of a note there again, where they are.
        choices: [OFF, { id: 'on', text: 'On', value: '${outputDir}/${outputFileName}-media', alsoValues: ['${outputDir}'] }]
    },
    lines: choice('Lines of a paragraph', '--wrap', undefined, [
        { id: 'automatic', text: 'Broken anew', alsoValues: ['auto'] },
        { id: 'preserve', text: 'As in the note', value: 'preserve' },
        { id: 'none', text: 'One long line', value: 'none' }
    ])
};

function toggle(
    label: string,
    option: string,
    description?: string,
    settings: Partial<SimpleControl> = {}
): SimpleControl {
    const on = { id: 'on', text: 'On', value: '', alsoValues: ['true'] };
    return { label, description, option, kind: 'toggle', choices: [{ ...OFF, alsoValues: ['false'] }, on], ...settings };
}

function choice(label: string, option: string, name: string | undefined, choices: SimpleChoice[]): SimpleControl {
    return { label, option, name, kind: 'choice', choices };
}

function look(option: string, fileChoice: string, description: string): SimpleControl {
    return {
        label: 'Look', description, option, kind: 'file', fileChoice, isExample: true,
        choices: [{ id: 'standard', text: 'Standard' }]
    };
}

function sameNames(names: string[]): SimpleChoice[] {
    return names.map(name => ({ id: name, text: name.charAt(0).toUpperCase() + name.slice(1), value: name }));
}
