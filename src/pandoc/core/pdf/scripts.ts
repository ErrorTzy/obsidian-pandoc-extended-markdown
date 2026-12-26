import { hasCharacter, parseCharacterRanges } from './characterRanges';

/**
 * What a font is needed for. The settings remember a font for each of them.
 * `symbols`, `code`, and `math` are characters of any script which the fonts of LaTeX lack.
 */
export type FontScript = keyof typeof SCRIPTS;

interface ScriptInfo {
    name: string;
    /** The OpenType tag, for scripts whose letters change their shape or order. Only LuaLaTeX sets them. */
    tag?: string;
    /** The script in Unicode, if it names one. */
    unicode?: string;
    rightToLeftLanguage?: string;
}

export const SCRIPTS = {
    'zh-Hans': { name: 'Chinese' },
    'zh-Hant': { name: 'Traditional Chinese' },
    ja: { name: 'Japanese' },
    ko: { name: 'Korean' },
    cyrillic: { name: 'Cyrillic', unicode: 'Cyrillic' },
    greek: { name: 'Greek', unicode: 'Greek' },
    armenian: { name: 'Armenian', unicode: 'Armenian' },
    georgian: { name: 'Georgian', unicode: 'Georgian' },
    arabic: { name: 'Arabic', unicode: 'Arabic', tag: 'arab', rightToLeftLanguage: 'ar' },
    hebrew: { name: 'Hebrew', unicode: 'Hebrew', tag: 'hebr', rightToLeftLanguage: 'he' },
    devanagari: { name: 'Devanagari', unicode: 'Devanagari', tag: 'dev2' },
    bengali: { name: 'Bengali', unicode: 'Bengali', tag: 'bng2' },
    gujarati: { name: 'Gujarati', unicode: 'Gujarati', tag: 'gjr2' },
    gurmukhi: { name: 'Gurmukhi', unicode: 'Gurmukhi', tag: 'gur2' },
    tamil: { name: 'Tamil', unicode: 'Tamil', tag: 'tml2' },
    telugu: { name: 'Telugu', unicode: 'Telugu', tag: 'tel2' },
    kannada: { name: 'Kannada', unicode: 'Kannada', tag: 'knd2' },
    malayalam: { name: 'Malayalam', unicode: 'Malayalam', tag: 'mlm2' },
    sinhala: { name: 'Sinhala', unicode: 'Sinhala', tag: 'sinh' },
    thai: { name: 'Thai', unicode: 'Thai', tag: 'thai' },
    lao: { name: 'Lao', unicode: 'Lao', tag: 'lao ' },
    khmer: { name: 'Khmer', unicode: 'Khmer', tag: 'khmr' },
    myanmar: { name: 'Burmese', unicode: 'Myanmar', tag: 'mym2' },
    tibetan: { name: 'Tibetan', unicode: 'Tibetan', tag: 'tibt' },
    other: { name: 'special letters' },
    symbols: { name: 'symbols' },
    emoji: { name: 'emoji' },
    code: { name: 'code' },
    math: { name: 'formulas' }
} as const satisfies Record<string, ScriptInfo>;

const CJK_SCRIPTS: FontScript[] = ['zh-Hans', 'zh-Hant', 'ja', 'ko'];
const UNICODE_SCRIPTS = Object.entries(SCRIPTS as Record<string, ScriptInfo>).flatMap(([id, { unicode }]) =>
    unicode ? [{ id: id as FontScript, pattern: new RegExp(`\\p{Script=${unicode}}`, 'u') }] : []);

/** The characters for which `xeCJK` and `luatexja` use the CJK font. */
const CJK_RANGES = parseCharacterRanges(
    '1100-11ff 2e80-2fdf 2ff0-303f 3040-33ff 3400-4dbf 4e00-9fff a960-a97f ac00-d7ff f900-faff fe30-fe4f ' +
    'ff00-ffef 20000-323af'
);

export function isFontScript(value: string): value is FontScript {
    return Object.keys(SCRIPTS).includes(value);
}

export function scriptInfo(script: FontScript): ScriptInfo {
    return SCRIPTS[script];
}

export function isCjkScript(script: FontScript): boolean {
    return CJK_SCRIPTS.includes(script);
}

/** Whether words cannot be read without a font, unlike symbols. */
export function hasWords(script: FontScript): boolean {
    return script !== 'symbols' && script !== 'emoji' && script !== 'code' && script !== 'math';
}

/** XeLaTeX can neither set these in another font than the text, nor change the shape of their letters. */
export function needsLualatex(script: FontScript): boolean {
    return script === 'emoji' || scriptInfo(script).tag !== undefined;
}

export function isCjkCharacter(code: number): boolean {
    return hasCharacter(CJK_RANGES, code);
}

/** The script of a character which is neither CJK nor emoji. */
export function findScript(character: string): FontScript {
    return UNICODE_SCRIPTS.find(({ pattern }) => pattern.test(character))?.id ??
        (/\p{L}/u.test(character) ? 'other' : 'symbols');
}
