import { hasCharacter, parseCharacterRanges } from './characterRanges';
import { readFormulaCharacters, readTextInMath, removeTextInMath } from './mathCharacters';
import { findScript, isCjkCharacter, scriptInfo } from './scripts';
import { normalizeNoteText, readNoteText } from '../utils/noteText';
import type { FormulaCharacters } from './mathCharacters';
import type { FontScript } from './scripts';

/** Characters of a note for which LaTeX needs another font than its own. */
export interface FontNeed {
    script: FontScript;
    characters: number[];
    /** A few words of the note with them. */
    sample: string;
}

export interface NoteCharacters {
    /** Whether pdfLaTeX can set all of them with its own fonts. */
    isBasic: boolean;
    needs: FontNeed[];
    /** The other characters of the text, which a font for the whole text needs too. */
    baseCharacters: number[];
    /** Those of `baseCharacters` which are surely typeset, unlike the names of properties and most marks. */
    bodyCharacters: number[];
    /** The visible characters of code, apart from CJK, for which the code has another font. */
    codeCharacters: number[];
    /** Nothing if there are no formulas. */
    formulas?: FormulaCharacters;
    /** The language of a note which is mostly written from right to left. */
    rightToLeftLanguage?: string;
}

/** What pdfLaTeX of TeX Live 2026 typesets in the text, with the template of Pandoc. */
const PDFLATEX_CHARACTERS = parseCharacterRanges(
    '9-a d 20-7e a0-125 128-137 139-13e 141-148 14a-165 168-17e 192 1c4-1d4 1e2-1e3 1e6-1eb 1f0 1f4-1f5 218-21b ' +
    '232-233 237 2c6-2c7 2d8-2d9 2db-2dd 1e02-1e03 1e0d 1e1e-1e21 1e25 1e30-1e31 1e37 1e43 1e45 1e47 1e5b 1e63 ' +
    '1e6d 1e8e-1e91 1e9e 1ef2-1ef3 200b-200c 2010-2016 2018-201a 201c-201e 2020-2022 2026 202f-2031 2039-203b 203d ' +
    '2044 204e 2052 20a1 20a4 20a6 20a9 20ab-20ac 20b1 2103 2116-2117 211e 2120 2122 2126-2127 212e 2190-2193 ' +
    '2329-232a 25e6 25ef 266a 27e8-27e9 fb00-fb06'
);
/**
 * Those of them which it does not typeset in code. Pandoc replaces the two spaces only in the text,
 * and Latin Modern Mono lacks the others.
 */
const PDFLATEX_TEXT_ONLY = parseCharacterRanges('132-133 1e9e 200b 202f 2031 2120 2122');
const LAST_ASCII = 0x7e;

/** What Latin Modern Roman has, the font of XeLaTeX and LuaLaTeX for the text. */
const LATIN_MODERN_CHARACTERS = parseCharacterRanges(
    '20-7e a0-131 134-137 139-148 14a-165 168-17f 18e 192 1a0-1a1 1af-1b0 1cd-1d4 1d7-1dd 1e6-1e7 1ea-1eb 1f0 ' +
    '1f4-1f5 1fa-201 204-205 208-209 20c-20d 210-211 214-215 218-21b 237 258-259 2be-2bf 2c6-2c7 2d8-2dd 300-304 ' +
    '306-30c 30f 311 323 326 32e-332 391-3a1 3a3-3a9 e3f 1e0c-1e0f 1e24-1e27 1e2a-1e2b 1e2e-1e2f 1e36-1e39 ' +
    '1e42-1e47 1e58-1e5d 1e62-1e63 1e6c-1e6f 1e80-1e85 1e92-1e93 1e97 1ea0-1ef9 2010-2011 2013-2014 2016 2018-201a ' +
    '201c-201e 2020-2022 2026 2030 2039-203b 203d 203f-2040 2044-2046 2052 2054 20a1 20a4 20a6 20a9 20ab-20ac 20b1 ' +
    '2103 2116-2117 211e 2126-2127 212e 2190-2193 2212 2215 2217 221a 221e 2222 2300 2329-232a 2422-2423 25e6 266a ' +
    '26ad-26ae 27e6-27e7 fb00-fb04'
);
/** Those of them which Latin Modern Mono lacks, their font for code. */
const LATIN_MODERN_TEXT_ONLY = parseCharacterRanges('fb00-fb04');

const MATH = /\$\$[\s\S]*?\$\$|\$[^\s$](?:[^$\n]*[^\s$])?\$(?!\d)/g;
const CITATION_KEY = /@[^\s;,\]]+/g;
/** Spaces and characters which only change how others look. */
const INVISIBLE = /[\p{Z}\p{C}\p{Variation_Selector}]/u;
const EMOJI = /\p{Emoji_Presentation}|\p{Emoji}\ufe0f/gu;
const SAMPLE_LENGTH = 12;

/** Characters which only one of the two kinds of Chinese has, from the most common ones. */
const SIMPLIFIED = '这国们个来时说为对会过发经现开关见长门问间书车东马鸟鱼师学么吗没谁让给红约级纪线练组细终结绝统继续维网罗义习乡买卖图标题记笔体';
const TRADITIONAL = '這國們個來時說為對會過發經現開關見長門問間書車東馬鳥魚師學麼嗎沒誰讓給紅約級紀線練組細終結絕統繼續維網羅義習鄉買賣圖標題記筆體';

/**
 * Finds the characters of `text`, a note with its properties. `language` is a tag such as `zh-TW`.
 * The answer for the last text is kept, as a note is planned again after each change of an option.
 */
export const readNoteCharacters = rememberLast(findNoteCharacters);

/** Whether a note is in Chinese by its property `lang`, or else by most of its text. */
export const isChineseNote = rememberLast(findChineseNote);

function rememberLast<T>(read: (text: string, language: string) => T): (text: string, language?: string) => T {
    let last: { text: string; language: string; result: T } | undefined;
    return (text, language = '') => {
        if (last?.text !== text || last.language !== language) last = { text, language, result: read(text, language) };
        return last.result;
    };
}

function findNoteCharacters(text: string, language: string): NoteCharacters {
    const note = normalizeNoteText(text);
    const { properties, prose: textWithMath, codeBlocks, inlineCode } = readNoteText(text);
    const code = [...codeBlocks, ...inlineCode];
    const formulas: string[] = [];
    const takeMath = (match: string) => {
        formulas.push(match);
        return ` ${readTextInMath(match)} ${keepCjk(match)} `;
    };
    // A title in the properties can have a formula too.
    const bodyText = textWithMath.replace(MATH, takeMath);
    const prose = properties.replace(MATH, takeMath) + bodyText;
    const emoji = new Set((note.match(EMOJI) ?? []).map(match => match.codePointAt(0)!));
    const groups = new Map<FontScript, Set<number>>();
    const add = (script: FontScript, character: number) => {
        groups.set(script, (groups.get(script) ?? new Set()).add(character));
    };

    const proseCharacters = uniqueCharacters(prose);
    const codeCharacters = uniqueCharacters(code.join(''));
    const cjk = [...new Set([...proseCharacters, ...codeCharacters])].filter(isCjkCharacter);
    const cjkScript = cjk.length > 0 ? findCjkScript(note, language) : undefined;
    for (const character of cjk) add(cjkScript!, character);
    for (const character of emoji) add('emoji', character);
    const needsFont = (character: number) => !isCjkCharacter(character) && !emoji.has(character) &&
        !hasCharacter(LATIN_MODERN_CHARACTERS, character) && !INVISIBLE.test(String.fromCodePoint(character));
    for (const character of proseCharacters.filter(needsFont)) {
        add(findScript(String.fromCodePoint(character)), character);
    }
    const needsCodeFont = (character: number) =>
        needsFont(character) || hasCharacter(LATIN_MODERN_TEXT_ONLY, character);
    for (const character of codeCharacters.filter(needsCodeFont)) add('code', character);

    const baseCharacters = proseCharacters.filter(character =>
        hasCharacter(LATIN_MODERN_CHARACTERS, character) && !INVISIBLE.test(String.fromCodePoint(character)));
    const body = new Set(uniqueCharacters(bodyText));

    const samples = findSamples(note, groups);

    return {
        isBasic: canPdflatexSet(prose, code, formulas),
        needs: Array.from(groups, ([script, characters]) => ({
            script,
            characters: [...characters].sort((a, b) => a - b),
            sample: samples.get(script) ?? ''
        })),
        baseCharacters,
        bodyCharacters: baseCharacters.filter(character =>
            body.has(character) && (character > 0x7e || /[0-9a-z]/i.test(String.fromCodePoint(character)))),
        codeCharacters: codeCharacters.filter(character =>
            !isCjkCharacter(character) && !emoji.has(character) && !INVISIBLE.test(String.fromCodePoint(character))),
        formulas: formulas.length > 0 ? readFormulaCharacters(formulas) : undefined,
        rightToLeftLanguage: findRightToLeftLanguage(prose)
    };
}

function findChineseNote(note: string, language: string): boolean {
    if (language.trim()) return /^(?:zh|cmn|yue)\b/i.test(language.trim());
    const prose = readNoteText(note).prose.replace(CITATION_KEY, ' ').replace(MATH, ' ');
    const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
    const words = prose.match(/\p{Script=Latin}+/gu)?.length ?? 0;
    // A word has about two characters.
    return han > 0 && han >= 2 * words && findCjkScript(prose, '').startsWith('zh');
}

/**
 * Whether pdfLaTeX has all characters where they stand. `prose` also has the properties. Code and
 * the text in formulas reach LaTeX as they are written. In the rest of a formula, pdfLaTeX stops at
 * letters with accents, and sets wrong characters for the others which are not ASCII.
 */
function canPdflatexSet(prose: string, code: string[], formulas: string[]): boolean {
    const isKnown = (character: number) => hasCharacter(PDFLATEX_CHARACTERS, character);
    const isKnownAsWritten = (character: number) => isKnown(character) && !hasCharacter(PDFLATEX_TEXT_ONLY, character);
    const written = [...code, ...formulas.map(readTextInMath)].join('');
    const math = formulas.map(removeTextInMath).join('');

    return uniqueCharacters(prose).every(isKnown) &&
        uniqueCharacters(written).every(isKnownAsWritten) &&
        uniqueCharacters(math).every(character => character <= LAST_ASCII && isKnown(character));
}

/** LuaLaTeX sets CJK characters in formulas too, in the font of the text. */
function keepCjk(math: string): string {
    return Array.from(math).filter(character => isCjkCharacter(character.codePointAt(0)!)).join('') || ' ';
}

function uniqueCharacters(text: string): number[] {
    return Array.from(new Set(text), character => character.codePointAt(0)!);
}

/** The kind of CJK text by the property `lang`, or else by the characters of `text`. */
export function findCjkScript(text: string, language: string): FontScript {
    if (/^zh-(?:Hant|TW|HK|MO)/i.test(language)) return 'zh-Hant';
    if (/^zh/i.test(language)) return 'zh-Hans';
    if (/^ja/i.test(language)) return 'ja';
    if (/^ko/i.test(language)) return 'ko';

    const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
    const han = count(/\p{Script=Han}/gu);
    const kana = count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu);
    const hangul = count(/\p{Script=Hangul}/gu);
    if (hangul > han && hangul > kana) return 'ko';
    // Chinese texts can also have a few kana, such as in names.
    if (kana * 10 > han) return 'ja';

    const simplified = count(new RegExp(`[${withoutCommon(SIMPLIFIED, TRADITIONAL)}]`, 'gu'));
    const traditional = count(new RegExp(`[${withoutCommon(TRADITIONAL, SIMPLIFIED)}]`, 'gu'));
    return traditional > simplified ? 'zh-Hant' : 'zh-Hans';
}

function withoutCommon(characters: string, others: string): string {
    return Array.from(characters).filter(character => !others.includes(character)).join('');
}

function findRightToLeftLanguage(text: string): string | undefined {
    const letters = text.match(/\p{L}/gu)?.length ?? 0;
    const hebrew = text.match(/\p{Script=Hebrew}/gu)?.length ?? 0;
    const arabic = text.match(/\p{Script=Arabic}/gu)?.length ?? 0;
    if ((hebrew + arabic) * 2 <= letters) return undefined;

    return scriptInfo(hebrew > arabic ? 'hebrew' : 'arabic').rightToLeftLanguage;
}

/**
 * A few words for each script. A sample starts where two of its characters first follow each other,
 * as a title is a better sample than a single character before it. The note is read once for all scripts.
 */
function findSamples(text: string, groups: Map<FontScript, Set<number>>): Map<FontScript, string> {
    const scripts = new Map<number, FontScript[]>();
    for (const [script, characters] of groups) {
        for (const character of characters) scripts.set(character, [...(scripts.get(character) ?? []), script]);
    }
    const first = new Map<FontScript, number>();
    const pair = new Map<FontScript, number>();
    let before: { scripts: FontScript[]; offset: number } = { scripts: [], offset: 0 };
    let offset = 0;
    for (const character of text) {
        const found = scripts.get(character.codePointAt(0)!) ?? [];
        for (const script of found) {
            if (!first.has(script)) first.set(script, offset);
            if (!pair.has(script) && before.scripts.includes(script)) pair.set(script, before.offset);
        }
        if (pair.size === groups.size) break;
        before = { scripts: found, offset };
        offset += character.length;
    }

    return new Map(Array.from(first, ([script, start]) =>
        [script, readSample(text, pair.get(script) ?? start, groups.get(script)!)]));
}

/** Starts with one of `characters`, and goes on as long as there are words. */
function readSample(text: string, start: number, characters: Set<number>): string {
    // Two code units are enough for each character.
    const all = Array.from(text.slice(start, start + 2 * SAMPLE_LENGTH)).slice(0, SAMPLE_LENGTH);
    const end = all.findIndex(character =>
        !characters.has(character.codePointAt(0)!) && !/[\p{L}\p{M} ]/u.test(character));

    return all.slice(0, Math.max(end < 0 ? all.length : end, 1)).join('').trim();
}
