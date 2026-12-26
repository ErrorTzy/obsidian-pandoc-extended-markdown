import { hasWords, isCjkScript, scriptInfo } from './scripts';
import type { FontRequest, PdfFontLibrary } from './fontLibrary';
import type { FontNeed, NoteCharacters } from './noteCharacters';
import type { PdfOption, PdfOptions } from './pdfOptions';
import type { FontScript } from './scripts';

/** The fonts which the user has chosen in the UI. */
export type RememberedFonts = Partial<Record<FontScript, string>>;

/** A font for the characters of a note which LaTeX lacks. */
export interface PdfFontChoice extends FontRequest {
    /** A few words of the note. */
    sample: string;
    /** Nothing if no installed font has the characters. */
    family?: string;
    /** Characters which the font does not have, like all others. */
    missing: number[];
    /** Is set if the preset or the note names the font, so that the user cannot choose one here. */
    setBy?: PdfOption;
}

export interface PdfFontPlan {
    fonts: PdfFontChoice[];
    /** Options which tell LaTeX about the fonts. */
    args: string[];
}

export interface PdfFontRequest {
    characters: NoteCharacters;
    options: PdfOptions;
    remembered: RememberedFonts;
    library: PdfFontLibrary;
}

/** The names under which LuaLaTeX finds the fonts that Pandoc uses by default. */
const DEFAULT_TEXT_FONT = 'Latin Modern Roman';
const DEFAULT_CODE_FONT = 'Latin Modern Mono';

/**
 * XeLaTeX sets the text in one font, apart from CJK and code. So this font needs all letters and
 * symbols of the note. It cannot set emoji, nor scripts whose letters change their shape.
 */
export async function chooseXelatexFonts(request: PdfFontRequest): Promise<PdfFontPlan> {
    const { needs } = request.characters;
    const isUnsupported = ({ script }: FontNeed) => script === 'emoji' || scriptInfo(script).tag !== undefined;
    const [cjk, text, code] = await Promise.all([
        chooseCjkFont(request),
        chooseTextFont(request),
        chooseCodeFont(request)
    ]);
    const unsupported = needs.filter(isUnsupported).map(need => ({ ...need, missing: need.characters }));

    return {
        fonts: [cjk, text, ...unsupported, code].filter(isDefined),
        args: [
            ...fontVariable('CJKmainfont', cjk),
            ...fontVariable('mainfont', text),
            ...fontVariable('monofont', code)
        ]
    };
}

/** LuaLaTeX can use other fonts for characters which the font of the text does not have. */
export async function chooseLualatexFonts(request: PdfFontRequest): Promise<PdfFontPlan> {
    const { characters: { needs, rightToLeftLanguage }, options: { variables } } = request;
    const [cjk, text, code] = await Promise.all([
        chooseCjkFont(request),
        chooseTextFont(request),
        chooseCodeFont(request)
    ]);
    const isTextComplete = text === undefined || isComplete(text);
    const fallbackNeeds = needs.filter(({ script }) => script === 'emoji' || scriptInfo(script).tag !== undefined ||
        (!isTextComplete && isPlainText(script)));
    const fallbacks = await Promise.all(fallbackNeeds.map(need => chooseFont(request, need)));
    const isCodeComplete = code === undefined || isComplete(code);
    const codeNeed = needs.find(({ script }) => script === 'code');
    const codeFallback = !isCodeComplete && codeNeed ? await chooseFont(request, codeNeed) : undefined;
    const emoji = fallbacks.find(({ script }) => script === 'emoji');
    const language = !variables.has('dir') && rightToLeftLanguage;

    return {
        fonts: [cjk, isTextComplete ? text : undefined, ...fallbacks, codeFallback ?? code].filter(isDefined),
        args: [
            ...fontVariable('CJKmainfont', cjk),
            ...fallbackVariables(variables, 'mainfont', DEFAULT_TEXT_FONT, isTextComplete ? text : undefined, fallbacks),
            ...fallbackVariables(variables, 'monofont', DEFAULT_CODE_FONT, isCodeComplete ? code : undefined,
                [codeFallback, emoji].filter(isDefined)),
            ...(language ? ['-M', 'dir=rtl', ...(variables.has('lang') ? [] : ['-M', `lang=${language}`])] : [])
        ]
    };
}

/** Whether nothing of the note is lost. */
export function isComplete({ family, missing, setBy }: PdfFontChoice): boolean {
    return setBy !== undefined || (family !== undefined && missing.length === 0);
}

async function chooseCjkFont(request: PdfFontRequest): Promise<PdfFontChoice | undefined> {
    const need = request.characters.needs.find(({ script }) => isCjkScript(script));
    if (!need) return undefined;
    const { options: { variables }, library } = request;
    const mainFont = variables.get('mainfont');
    // The font of the text can also be a CJK font. One which is not known is left to the user.
    const isMainFont = mainFont && !(await library.findMissing(mainFont.value, need.characters))?.length;

    return chooseFont(request, need, variables.get('CJKmainfont') ?? (isMainFont ? mainFont : undefined));
}

/** Chooses one font for all letters and symbols which are not CJK. */
async function chooseTextFont(request: PdfFontRequest): Promise<PdfFontChoice | undefined> {
    const { needs, baseCharacters } = request.characters;
    const textNeeds = needs.filter(({ script }) => isPlainText(script));
    const first = textNeeds.find(({ script }) => hasWords(script)) ?? textNeeds[0];
    if (!first) return undefined;

    return chooseFont(
        request,
        { ...first, characters: textNeeds.flatMap(({ characters }) => characters) },
        request.options.variables.get('mainfont'),
        baseCharacters
    );
}

async function chooseCodeFont(request: PdfFontRequest): Promise<PdfFontChoice | undefined> {
    const { needs, baseCharacters } = request.characters;
    const need = needs.find(({ script }) => script === 'code');

    return need && chooseFont(request, need, request.options.variables.get('monofont'), baseCharacters);
}

async function chooseFont(
    { library, remembered }: PdfFontRequest,
    need: FontNeed,
    setBy?: PdfOption,
    baseCharacters?: number[]
): Promise<PdfFontChoice> {
    if (setBy) return { ...need, family: setBy.value, missing: [], setBy };
    const font = await library.choose({ ...need, baseCharacters }, remembered[need.script]);

    return { ...need, baseCharacters, family: font?.family, missing: font?.missing ?? need.characters };
}

function fontVariable(name: string, font: PdfFontChoice | undefined): string[] {
    return font?.family && !font.setBy ? ['-V', `${name}=${font.family}`] : [];
}

function fallbackVariables(
    variables: PdfOptions['variables'],
    name: string,
    defaultFont: string,
    font: PdfFontChoice | undefined,
    fallbacks: PdfFontChoice[]
): string[] {
    const own = fontVariable(name, font);
    const found = fallbacks.filter(({ family }) => family !== undefined);
    if (found.length === 0 || variables.has(`${name}fallback`)) return own;

    return [
        ...(own.length > 0 || variables.has(name) ? own : ['-V', `${name}=${defaultFont}`]),
        ...found.flatMap(({ family, script }) => ['-V', `${name}fallback=${family}:${fontFeatures(script)}`])
    ];
}

function fontFeatures(script: FontScript): string {
    const { tag } = scriptInfo(script);
    if (tag) return `mode=harf;script=${tag.trim()}`;
    return script === 'emoji' ? 'mode=harf' : '';
}

function isPlainText(script: FontScript): boolean {
    return !isCjkScript(script) && scriptInfo(script).tag === undefined && script !== 'emoji' && script !== 'code';
}

function isDefined<T>(value: T | undefined): value is T {
    return value !== undefined;
}
