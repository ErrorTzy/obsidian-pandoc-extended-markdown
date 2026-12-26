import { parsePandocFormatValue } from '../catalog/formatExtensions';
import { renderExportTemplate, renderExportTemplates } from '../templates/template';
import { PANDOC_STYLE } from './styles';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';

/** What the user has set about citations in a preset or in the properties of a note. */
export interface CitationOptions {
    /** Whether the preset has the option `--citeproc`. */
    hasCiteproc: boolean;
    /** Whether the preset leaves citations to something else, or reads options from files. */
    isHandledElsewhere: boolean;
    /** Whether `@fig:x` and the like are references for pandoc-crossref. */
    hasCrossref: boolean;
    preset: CitationFiles;
    note: CitationFiles;
}

export interface CitationFiles {
    bibliography: string[];
    /** `PANDOC_STYLE` if the style of Pandoc is chosen. */
    style?: string;
}

/** One option in arguments, with the name and value which it has in the metadata if it sets one. */
export interface CitationArgument {
    name: 'citeproc' | 'bibliography' | 'csl' | 'other';
    value: string;
    /** How many arguments it takes. */
    length: number;
}

/** These list the sources themselves instead of citing them. */
const BIBLIOGRAPHY_FORMATS = ['bibtex', 'biblatex', 'csljson'];
const OPTION = /^(--[a-z-]+|-[CFMd])(?:=?([\s\S]+))?$/;
const ELSEWHERE = ['--natbib', '--biblatex', '--defaults', '-d', '--metadata-file'];
const FILTERS = ['--filter', '-F'];

/** Whether Pandoc reads and writes citations for a profile, which has to read the note itself. */
export function canHaveCitations(profile: ExportProfile, variables: ExportVariables): profile is PandocExportProfile {
    if (profile.type !== 'pandoc') return false;
    const render = (template: string) => renderExportTemplate(template, variables);
    const from = parsePandocFormatValue(render(profile.from ?? variables.fromFormat));
    const extension = from.modifiers.filter(({ name }) => name === 'citations').pop()?.operator;
    const reads = extension === '+' || (from.baseFormat === 'markdown' && extension !== '-');

    return reads && render(profile.inputPath ?? '${currentPath}') === variables.currentPath &&
        !BIBLIOGRAPHY_FORMATS.includes(parsePandocFormatValue(render(profile.to)).baseFormat);
}

export function readCitationOptions(profile: PandocExportProfile, variables: ExportVariables): CitationOptions {
    const args = renderExportTemplates(profile.extraArgs, variables);
    const metadata = Object.entries(profile.metadata ?? {})
        .map(([key, value]) => readMetadata(`${key}=${renderExportTemplate(value, variables)}`));
    const options: CitationOptions = {
        hasCiteproc: false,
        isHandledElsewhere: false,
        hasCrossref: false,
        preset: { bibliography: [] },
        note: readNoteFiles(variables.metadata ?? {})
    };

    const addArgument = ({ name, value }: Pick<CitationArgument, 'name' | 'value'>) => {
        if (name === 'citeproc') options.hasCiteproc = true;
        if (name === 'bibliography') options.preset.bibliography.push(value);
        if (name === 'csl') options.preset.style = value;
    };
    metadata.forEach(addArgument);
    for (let index = 0; index < args.length;) {
        const [, name, attached] = OPTION.exec(args[index]) ?? [];
        const filter = FILTERS.includes(name) ? attached ?? args[index + 1] ?? '' : '';
        if (/citeproc/.test(filter) || ELSEWHERE.includes(name)) options.isHandledElsewhere = true;
        if (/pandoc-crossref/.test(filter)) options.hasCrossref = true;
        const argument = readCitationArgument(args, index);
        addArgument(argument);
        index += argument.length;
    }
    return options;
}

/** Reads the option at `index`, such as `--csl x`, `--csl=x`, or `-M csl=x`. */
export function readCitationArgument(args: string[], index: number): CitationArgument {
    const [, option, attached] = OPTION.exec(args[index]) ?? [];
    if (option === '--citeproc' || option === '-C') return { name: 'citeproc', value: '', length: 1 };
    const value = attached ?? args[index + 1] ?? '';
    const length = attached === undefined ? 2 : 1;
    if (option === '--bibliography') return { name: 'bibliography', value, length };
    if (option === '--csl') return { name: 'csl', value, length };
    if (option === '--metadata' || option === '-M') return { ...readMetadata(value), length };
    return { name: 'other', value: '', length: 1 };
}

/** Reads a value as in `-M key=value`. */
export function readMetadata(text: string): Pick<CitationArgument, 'name' | 'value'> {
    const [, key, value = 'true'] = /^([^=:]+)(?:[=:]([\s\S]*))?$/.exec(text) ?? [];
    if (key === 'bibliography') return { name: 'bibliography', value };
    // Any value which is no text makes Pandoc use its own style.
    if (key === 'csl' || key === 'citation-style') {
        return { name: 'csl', value: /^(?:true|false)$/i.test(value) ? PANDOC_STYLE : value };
    }
    return { name: 'other', value: '' };
}

function readNoteFiles(metadata: Record<string, unknown>): CitationFiles {
    const style = metadata.csl ?? metadata['citation-style'];
    return {
        bibliography: [metadata.bibliography].flat()
            .filter((path): path is string => typeof path === 'string' && path.trim() !== ''),
        style: typeof style === 'boolean' ? PANDOC_STYLE : typeof style === 'string' && style.trim() ? style : undefined
    };
}
