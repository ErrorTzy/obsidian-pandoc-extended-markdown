import { hasCharacter, parseCharacterRanges } from './characterRanges';
import { readFormulaCharacters, readTextInMath } from './mathCharacters';
import { findScript, isCjkCharacter, scriptInfo } from './scripts';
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

/** What pdfLaTeX of TeX Live 2026 typesets with the template of Pandoc. */
const PDFLATEX_CHARACTERS = parseCharacterRanges(
    '9-a d 20-7e a0-125 128-137 139-13e 141-148 14a-165 168-17e 192 1c4-1d4 1e2-1e3 1e6-1eb 1f0 1f4-1f5 218-21b ' +
    '232-233 237 2c6-2c7 2d8-2d9 2db-2dd 1e02-1e03 1e0d 1e1e-1e21 1e25 1e30-1e31 1e37 1e43 1e45 1e47 1e5b 1e63 ' +
    '1e6d 1e8e-1e91 1e9e 1ef2-1ef3 200b-200c 2010-2016 2018-201a 201c-201e 2020-2022 2026 202f-2031 2039-203b 203d ' +
    '2044 204e 2052 20a1 20a4 20a6 20a9 20ab-20ac 20b1 2103 2116-2117 211e 2120 2122 2126-2127 212e 2190-2193 ' +
    '2329-232a 25e6 25ef 266a 27e8-27e9 fb00-fb06'
);

/** What both Latin Modern Roman and Latin Modern Mono have, the fonts of XeLaTeX and LuaLaTeX. */
const LATIN_MODERN_CHARACTERS = parseCharacterRanges(
    '20-7e a0-131 134-137 139-148 14a-165 168-17f 18e 192 1a0-1a1 1af-1b0 1cd-1d4 1d7-1dd 1e6-1e7 1ea-1eb 1f0 ' +
    '1f4-1f5 1fa-201 204-205 208-209 20c-20d 210-211 214-215 218-21b 237 258-259 2be-2bf 2c6-2c7 2d8-2dd 300-304 ' +
    '306-30c 30f 311 323 326 32e-332 391-3a1 3a3-3a9 e3f 1e0c-1e0f 1e24-1e27 1e2a-1e2b 1e2e-1e2f 1e36-1e39 ' +
    '1e42-1e47 1e58-1e5d 1e62-1e63 1e6c-1e6f 1e80-1e85 1e92-1e93 1e97 1ea0-1ef9 2010-2011 2013-2014 2016 2018-201a ' +
    '201c-201e 2020-2022 2026 2030 2039-203b 203d 203f-2040 2044-2046 2052 2054 20a1 20a4 20a6 20a9 20ab-20ac 20b1 ' +
    '2103 2116-2117 211e 2126-2127 212e 2190-2193 2212 2215 2217 221a 221e 2222 2300 2329-232a 2422-2423 25e6 266a ' +
    '26ad-26ae 27e6-27e7 fb00-fb04'
);

const PROPERTIES = /^---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$(?![\s\S]))/;
const FENCED_CODE = /^[ \t>]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t>]*\1|$(?![\s\S]))/gm;
const CODE_MARKS = /^[ \t>]*(?:`{3,}|~{3,})[^\n]*$|^`|`$/gm;
const INLINE_CODE = /`[^`\n]+`/g;
const MATH = /\$\$[\s\S]*?\$\$|\$[^\s$](?:[^$\n]*[^\s$])?\$(?!\d)/g;
const CITATION_KEY = /@[^\s;,\]]+/g;
/** Spaces and characters which only change how others look. */
const INVISIBLE = /[\p{Z}\p{C}\p{Variation_Selector}]/u;
const EMOJI = /\p{Emoji_Presentation}|\p{Emoji}\ufe0f/gu;
const SAMPLE_LENGTH = 12;

/** Characters which only one of the two kinds of Chinese has, from the most common ones. */
const SIMPLIFIED = '这国们个来时说为对会过发经现开关见长门问间书车东马鸟鱼师学么吗没谁让给红约级纪线练组细终结绝统继续维网罗义习乡买卖图标题记笔体';
const TRADITIONAL = '這國們個來時說為對會過發經現開關見長門問間書車東馬鳥魚師學麼嗎沒誰讓給紅約級紀線練組細終結絕統繼續維網羅義習鄉買賣圖標題記筆體';

/** Finds the characters of `text`, a note with its properties. `language` is a tag such as `zh-TW`. */
export function readNoteCharacters(text: string, language = ''): NoteCharacters {
    const note = text.replace(/^\ufeff/, '');
    const code: string[] = [];
    const takeCode = (match: string) => {
        code.push(match);
        return ' ';
    };
    const formulas: string[] = [];
    const takeMath = (match: string) => {
        formulas.push(match);
        return ` ${readTextInMath(match)} ${keepCjk(match)} `;
    };
    const prose = note.replace(FENCED_CODE, takeCode).replace(INLINE_CODE, takeCode).replace(MATH, takeMath);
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
    for (const character of codeCharacters.filter(needsFont)) add('code', character);

    const baseCharacters = proseCharacters.filter(character =>
        hasCharacter(LATIN_MODERN_CHARACTERS, character) && !INVISIBLE.test(String.fromCodePoint(character)));
    const body = new Set(uniqueCharacters(prose.replace(PROPERTIES, '')));

    return {
        isBasic: uniqueCharacters(note).every(character => hasCharacter(PDFLATEX_CHARACTERS, character)),
        needs: Array.from(groups, ([script, characters]) => ({
            script,
            characters: [...characters].sort((a, b) => a - b),
            sample: findSample(note, characters)
        })),
        baseCharacters,
        bodyCharacters: baseCharacters.filter(character =>
            body.has(character) && (character > 0x7e || /[0-9a-z]/i.test(String.fromCodePoint(character)))),
        codeCharacters: uniqueCharacters(code.map(text => text.replace(CODE_MARKS, '')).join('')).filter(character =>
            !isCjkCharacter(character) && !emoji.has(character) && !INVISIBLE.test(String.fromCodePoint(character))),
        formulas: formulas.length > 0 ? readFormulaCharacters(formulas) : undefined,
        rightToLeftLanguage: findRightToLeftLanguage(prose)
    };
}

/** Whether a note is in Chinese by its property `lang`, or else by most of its text. */
export function isChineseNote(note: string, language = ''): boolean {
    if (language.trim()) return /^(?:zh|cmn|yue)\b/i.test(language.trim());
    const prose = note.replace(/^\ufeff/, '').replace(PROPERTIES, '').replace(CITATION_KEY, ' ')
        .replace(FENCED_CODE, ' ').replace(INLINE_CODE, ' ').replace(MATH, ' ');
    const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
    const words = prose.match(/\p{Script=Latin}+/gu)?.length ?? 0;
    // A word has about two characters.
    return han > 0 && han >= 2 * words && findCjkScript(prose, '').startsWith('zh');
}

/** LuaLaTeX sets CJK characters in formulas too, in the font of the text. */
function keepCjk(math: string): string {
    return Array.from(math).filter(character => isCjkCharacter(character.codePointAt(0)!)).join('') || ' ';
}

function uniqueCharacters(text: string): number[] {
    return Array.from(new Set(text), character => character.codePointAt(0)!);
}

function findCjkScript(text: string, language: string): FontScript {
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

/** Starts with the first of `characters`, and goes on as long as there are words. */
function findSample(text: string, characters: Set<number>): string {
    const all = Array.from(text);
    const isWanted = (character = '') => character !== '' && characters.has(character.codePointAt(0)!);
    // A title is a better sample than a single character before it.
    const start = Math.max(0, all.findIndex((character, index) => isWanted(character) && isWanted(all[index + 1])));
    const first = isWanted(all[start]) ? start : all.findIndex(isWanted);
    let end = first;
    while (end < all.length && end - first < SAMPLE_LENGTH &&
        (isWanted(all[end]) || /[\p{L}\p{M} ]/u.test(all[end]))) end += 1;

    return all.slice(first, Math.max(end, first + 1)).join('').trim();
}
