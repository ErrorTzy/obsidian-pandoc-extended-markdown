import { extname } from '../utils/pathUtils';
import { resolveProfileOutputPath } from '../args/profileArgs';
import { parsePandocFormatValue } from '../catalog/formatExtensions';
import { renderExportTemplate, renderExportTemplates } from '../templates/template';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';
import type { ProfileDraft } from '../types';

export type LatexEngine = 'pdflatex' | 'xelatex' | 'lualatex';

/** Where the user has set something. */
export type PdfOptionSource = 'preset' | 'note';

export interface PdfOption {
    value: string;
    source: PdfOptionSource;
}

/** What the user has decided about a PDF, in the preset or in the properties of the note. */
export interface PdfOptions {
    engine?: PdfOption;
    /** Variables of the template, such as `mainfont`. */
    variables: Map<string, PdfOption>;
    /** The texts of the preset which are typeset, such as a title. */
    texts: string[];
    /** Whether a file of the preset has properties, which are not read here and can name fonts. */
    hasMetadataFile?: boolean;
}

const ENGINE_OPTION = '--pdf-engine';
const METADATA_FILE_OPTION = '--metadata-file';
/** Without an engine, Pandoc uses LaTeX for these. */
const LATEX_FORMATS = ['pdf', 'latex', 'beamer'];
/**
 * Engines which a note may name. With a path, or with `latexmk` and `context`, a note from someone
 * else could run any program.
 */
const NOTE_ENGINES = ['pdflatex', 'xelatex', 'lualatex', 'tectonic', 'typst', 'weasyprint'];

/** Reads the options of a profile which writes a PDF with LaTeX or the engine of the user, else nothing. */
export function readPdfOptions(profile: ExportProfile, variables: ExportVariables): PdfOptions | undefined {
    if (profile.type !== 'pandoc') return undefined;
    const to = parsePandocFormatValue(renderExportTemplate(profile.to, variables)).baseFormat;
    const isPdf = to === 'pdf' || extname(resolveProfileOutputPath(profile, variables)).toLowerCase() === '.pdf';
    if (!isPdf) return undefined;

    const options = readPdfArguments(profile, variables);
    // A defaults file can set anything, which is not known here.
    if (options.hasDefaultsFile && !options.engine) return undefined;
    const noteEngine = variables.metadata?.['pdf-engine'];
    if (!options.engine && typeof noteEngine === 'string' && NOTE_ENGINES.includes(noteEngine)) {
        options.engine = { value: noteEngine, source: 'note' };
    }
    return options.engine || LATEX_FORMATS.includes(to) ? options : undefined;
}

/** The name of a LaTeX program without its folder, or nothing for other engines. */
export function toLatexEngine(engine: string): LatexEngine | undefined {
    const name = /([^\\/]+?)(?:\.exe)?$/i.exec(engine)?.[1].toLowerCase();
    return name === 'pdflatex' || name === 'xelatex' || name === 'lualatex' ? name : undefined;
}

/** Without an engine, the plugin chooses it again. */
export function setPdfEngine(profile: ExportProfile, engine?: LatexEngine): ExportProfile {
    if (profile.type !== 'pandoc') return profile;
    const args = profile.extraArgs ?? [];
    const others = args.filter((arg, index) =>
        arg !== ENGINE_OPTION && !arg.startsWith(`${ENGINE_OPTION}=`) && args[index - 1] !== ENGINE_OPTION);

    return { ...profile, extraArgs: engine ? [...others, `${ENGINE_OPTION}=${engine}`] : others };
}

/** Like `setPdfEngine` for a preset which is being edited. */
export function setDraftPdfEngine(draft: ProfileDraft, engine?: LatexEngine): void {
    const others = draft.optionRows.filter(({ key }) => key.trim().split('=')[0] !== ENGINE_OPTION);
    draft.optionRows = engine ? [...others, { key: ENGINE_OPTION, value: engine }] : others;
}

function readPdfArguments(profile: PandocExportProfile, variables: ExportVariables) {
    const args = renderExportTemplates(profile.extraArgs, variables);
    const options: PdfOptions & { hasDefaultsFile: boolean } = {
        variables: new Map(),
        texts: [],
        hasDefaultsFile: false
    };
    const setVariable = (key: string, value: unknown, source: PdfOptionSource) => {
        const text = typeof value === 'string' || typeof value === 'number' ? String(value) : JSON.stringify(value);
        options.variables.set(key, { value: text ?? '', source });
        if (source === 'preset') options.texts.push(text);
    };

    for (const [key, value] of Object.entries(variables.metadata ?? {})) setVariable(key, value, 'note');
    for (const [key, value] of Object.entries(profile.metadata ?? {})) {
        setVariable(key, renderExportTemplate(value, variables), 'preset');
    }
    for (let index = 0; index < args.length; index += 1) {
        const [, name, attached] = /^(--[a-z-]+|-[VMd])(?:=?([\s\S]+))?$/.exec(args[index]) ?? [];
        if (!name) continue;
        const isVariable = ['-V', '--variable', '-M', '--metadata'].includes(name);
        const isDefaults = name === '-d' || name === '--defaults';
        if (!isVariable && !isDefaults && name !== ENGINE_OPTION && name !== METADATA_FILE_OPTION) continue;
        const value = attached ?? args[index += 1] ?? '';
        if (name === ENGINE_OPTION) options.engine = { value, source: 'preset' };
        if (name === METADATA_FILE_OPTION) options.hasMetadataFile = true;
        if (isDefaults) options.hasDefaultsFile = true;
        if (isVariable) {
            const [, key, text] = /^([^=:]+)(?:[=:]([\s\S]*))?$/.exec(value) ?? [];
            if (key) setVariable(key, text ?? 'true', 'preset');
        }
    }
    return options;
}
