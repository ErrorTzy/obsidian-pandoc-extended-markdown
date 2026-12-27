import { findMissingSymbols, isWordInMath } from './mathCharacters';
import { hasWords, isCjkCharacter, isCjkScript, needsLualatex, scriptInfo } from './scripts';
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
    /** Characters which the font does not have. If the plugin has chosen it, no other font has all of them. */
    missing: number[];
    /** Is set if the preset or the note names the font, so that the user cannot choose one here. */
    setBy?: PdfOption;
    /** Is set if LaTeX uses its own font instead, as this one is not made for formulas. */
    isIgnored?: boolean;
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
const PAGE_NUMBER_CHARACTERS = Array.from('0123456789', digit => digit.charCodeAt(0));

/**
 * XeLaTeX sets the text in one font, apart from CJK and code. So this font needs all letters and
 * symbols of the note. It cannot set emoji, nor scripts whose letters change their shape.
 */
export async function chooseXelatexFonts(request: PdfFontRequest): Promise<PdfFontPlan> {
    const { needs } = request.characters;
    const [cjk, text, code, math] = await Promise.all([
        chooseCjkFont(request),
        chooseTextFont(request),
        chooseCodeFont(request),
        checkMathFont(request)
    ]);
    const unsupported = needs.filter(({ script }) => needsLualatex(script)).map(need => ({ ...need, missing: need.characters }));

    return {
        fonts: [cjk, text, ...unsupported, code, math].filter(isDefined),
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
    // `luatexja` sets these in the CJK font, also in formulas.
    const math = await checkMathFont(request, cjk && isShownByLuatexja);
    const isTextComplete = text === undefined || isComplete(text);
    const fallbackNeeds = [
        ...needs.filter(({ script }) => needsLualatex(script)),
        ...(isTextComplete ? [] : text.setBy ? [missingNeed(text)] : needs.filter(({ script }) => isPlainText(script)))
    ];
    const fallbacks = await Promise.all(fallbackNeeds.map(need => chooseFont(request, need)));
    const isCodeComplete = code === undefined || isComplete(code);
    const codeNeed = needs.find(({ script }) => script === 'code');
    const lackingCode = isCodeComplete ? undefined : code.setBy ? missingNeed(code) : codeNeed;
    const codeFallback = lackingCode && await chooseFont(request, lackingCode);
    const emoji = fallbacks.find(({ script }) => script === 'emoji');
    const language = !variables.has('dir') && rightToLeftLanguage;

    return {
        fonts: [cjk, isTextComplete ? text : undefined, ...fallbacks, codeFallback ?? code, math].filter(isDefined),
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
export function isComplete({ family, missing }: PdfFontChoice): boolean {
    return family !== undefined && missing.length === 0;
}

async function chooseCjkFont(request: PdfFontRequest): Promise<PdfFontChoice | undefined> {
    const need = request.characters.needs.find(({ script }) => isCjkScript(script));
    if (!need) return undefined;
    const { options: { variables }, library } = request;
    const mainFont = variables.get('mainfont');
    // The font of the text can also be a CJK font. One which is not known is mostly a Latin font of LaTeX.
    const missing = mainFont && await library.findMissing(mainFont.value, need.characters);
    const isMainFont = missing?.length === 0;

    return chooseFont(request, need, variables.get('CJKmainfont') ?? (isMainFont ? mainFont : undefined));
}

/** Chooses one font for all letters and symbols which are not CJK. */
async function chooseTextFont(request: PdfFontRequest): Promise<PdfFontChoice | undefined> {
    const { needs, baseCharacters, bodyCharacters } = request.characters;
    const textNeeds = needs.filter(({ script }) => isPlainText(script));
    const first = textNeeds.find(({ script }) => hasWords(script)) ?? textNeeds[0];
    const setBy = request.options.variables.get('mainfont');
    if (setBy) {
        // This font also sets the characters which the fonts of LaTeX have.
        const characters = [...new Set([
            ...textNeeds.flatMap(need => need.characters), ...bodyCharacters, ...PAGE_NUMBER_CHARACTERS
        ])];
        const font = await chooseFont(request, { ...(first ?? { script: 'other', sample: '' }), characters }, setBy);
        return first || font.missing.length > 0 ? font : undefined;
    }
    if (!first) return undefined;

    return chooseFont(
        request,
        { ...first, characters: textNeeds.flatMap(({ characters }) => characters) },
        undefined,
        baseCharacters
    );
}

async function chooseCodeFont(request: PdfFontRequest): Promise<PdfFontChoice | undefined> {
    const { needs, baseCharacters, codeCharacters } = request.characters;
    const need = needs.find(({ script }) => script === 'code');
    const setBy = request.options.variables.get('monofont');
    if (!setBy) return need && chooseFont(request, need, undefined, baseCharacters);

    const font = await chooseFont(request, { script: 'code', sample: '', ...need, characters: codeCharacters }, setBy);
    return need || font.missing.length > 0 ? font : undefined;
}

/** The plugin leaves the font of formulas to LaTeX and the user, and only finds out what will be missing. */
async function checkMathFont(
    { characters: { formulas }, library, options }: PdfFontRequest,
    isShown: (code: number) => boolean = () => false
): Promise<PdfFontChoice | undefined> {
    if (!formulas) return undefined;
    const setBy = options.variables.get('mathfont');
    const info = setBy && await library.readMathFont(setBy.value);
    const isIgnored = info?.isMath === false;
    // Of a font which is not known, nothing can be said about its symbols.
    const symbols = setBy && !info ? [] : findMissingSymbols(formulas, isIgnored ? undefined : info?.characters);
    const missing = [...formulas.literal.filter(code => isWordInMath(code) && !isShown(code)), ...symbols];
    if (!setBy && missing.length === 0) return undefined;

    return {
        script: 'math',
        characters: formulas.literal,
        sample: '',
        family: setBy?.value,
        missing,
        setBy,
        ...(isIgnored ? { isIgnored } : {})
    };
}

function isShownByLuatexja(code: number): boolean {
    return isCjkCharacter(code) || /\p{Script=Cyrillic}/u.test(String.fromCodePoint(code));
}

async function chooseFont(
    { library, remembered }: PdfFontRequest,
    need: FontNeed,
    setBy?: PdfOption,
    baseCharacters?: number[]
): Promise<PdfFontChoice> {
    if (setBy) {
        // Of assumed fonts, not all characters are known.
        const missing = await library.isComplete() ? await library.findMissing(setBy.value, need.characters) : [];
        return { ...need, family: setBy.value, missing: missing ?? [], setBy };
    }
    const font = await library.choose({ ...need, baseCharacters }, remembered[need.script]);

    return { ...need, baseCharacters, family: font?.family, missing: font?.missing ?? need.characters };
}

function missingNeed({ missing, script }: PdfFontChoice): FontNeed {
    return { script, characters: missing, sample: String.fromCodePoint(...missing.slice(0, 12)) };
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
    return !isCjkScript(script) && scriptInfo(script).tag === undefined && script !== 'emoji' &&
        script !== 'code' && script !== 'math';
}

function isDefined<T>(value: T | undefined): value is T {
    return value !== undefined;
}
