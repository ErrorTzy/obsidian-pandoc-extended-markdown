import { hasCharacter, parseCharacterRanges } from './characterRanges';
import { isCjkCharacter } from './scripts';

export interface FormulaCharacters {
    /** Written into a formula as they are, and not in `\text{…}`. Only those which are not ASCII. */
    literal: number[];
    /** What commands such as `\alpha` need, as far as they are known here. */
    commands: number[];
}

/** What XeLaTeX and LuaLaTeX of TeX Live 2026 show in a formula with their own font. */
const MATH_CHARACTERS = parseCharacterRanges(
    'a1-a9 ab-ac ae-b4 b6-b9 bb-bf d7 f0 f7 131 237 391-3a1 3a3-3a9 3b1-3c9 3d1 3d5-3d6 3f0-3f1 3f4-3f5 2010 ' +
    '2012-201a 201c-201e 2020-2022 2026 2030-2037 2039-203b 203d 2044 2052 2057 2070-2071 2074-208e 2090-2093 ' +
    '2095-209c 20a1 20ac 2102-2103 2107 2109-2113 2115-211e 2120 2122 2124 2127-2128 212b-212e 2130-2131 2133 ' +
    '2135-2138 213c-2140 2145-2149 2150-215e 2189 2190-219b 219e-21a7 21a9-21ae 21b0-21b7 21ba-21dd 21e6-21e9 ' +
    '21f3 21f5-21f6 2200-221a 221d-22af 22b2-22d3 22d5-22f1 2300 2305-2306 2308-230b 2310 2319 231c-2323 ' +
    '2329-232a 239b-23ad 23b2-23b5 23b7 23d0 23dc-23e1 2422-2423 2500 2502 250c 2510 2514 2518 251c 2524 252c ' +
    '2534 253c 2581 2588 2591-2593 25a0-25a1 25aa-25ad 25b2-25b3 25b6-25b7 25bc-25bd 25c0-25c1 25ca-25cb 25cf ' +
    '25e6 25ef 2660-2667 266a 266d-266f 26ad-26ae 2713 2720 275a 27a1 27c2 27d8-27de 27e0-27e3 27e6-27eb ' +
    '27ee-27ef 27f4-27ff 2906-2907 2a00-2a06 2a09 2a0c 2a11 2a2f 2a3f 2a7d-2a7e 2a85-2a8c 2a95-2a96 2aaf-2ab0 ' +
    '2b04-2b07 2b0c-2b0d 2b1a 2b31 2b33 2e18 1d400-1d7ff'
);
/** Greek letters, primes, small digits, and fractions, which `unicode-math` makes from other characters. */
const COMPOSED_CHARACTERS = parseCharacterRanges(
    'b2-b3 b9 bc-be 391-3a9 3b1-3c9 3d1 3d5-3d6 3f0-3f1 3f4-3f5 2032-2037 2057 2070-209c 2150-215e 2189'
);

const TEXT_IN_MATH = /\\(?:text(?:rm|sf|tt|bf|it|normal|up|md)?|mbox)\s*\{([^{}]*)\}/g;
const COMMAND = /\\([A-Za-z]+)/g;
const INVISIBLE = /[\p{Z}\p{C}\p{M}]/u;
/** The small letters in Unicode, from U+1D6FC on. */
const GREEK_START = 0x1d6fc;
const GREEK_COMMANDS = [
    'alpha', 'beta', 'gamma', 'delta', 'varepsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu',
    'xi', '', 'pi', 'rho', 'varsigma', 'sigma', 'tau', 'upsilon', 'varphi', 'chi', 'psi', 'omega', '', 'epsilon',
    'vartheta', 'varkappa', 'phi', 'varrho', 'varpi'
];
const SYMBOL_COMMANDS: Record<string, number> = { iint: 0x222c, iiint: 0x222d, oint: 0x222e, coprod: 0x2210 };

/** The parts of a formula which are set like the text around it. */
export function readTextInMath(math: string): string {
    return Array.from(math.matchAll(TEXT_IN_MATH), ([, text]) => text).join(' ');
}

/** A formula without these parts. */
export function removeTextInMath(math: string): string {
    return math.replace(TEXT_IN_MATH, ' ');
}

export function readFormulaCharacters(formulas: readonly string[]): FormulaCharacters {
    const math = removeTextInMath(formulas.join('\n'));
    const names = Array.from(math.matchAll(COMMAND), ([, name]) => name);
    const commands = names.flatMap(name => {
        const greek = GREEK_COMMANDS.indexOf(name);
        return greek >= 0 ? [GREEK_START + greek] : SYMBOL_COMMANDS[name] ?? [];
    });

    return {
        literal: [...new Set(math)]
            .filter(character => character > '~' && !INVISIBLE.test(character))
            .map(character => character.codePointAt(0)!),
        commands: [...new Set(commands)]
    };
}

/** Letters of words, which a formula only shows in `\text{…}`, whatever its font has. */
export function isWordInMath(code: number): boolean {
    return isCjkCharacter(code) ||
        (!hasCharacter(MATH_CHARACTERS, code) && /\p{L}/u.test(String.fromCodePoint(code)));
}

/** The symbols of formulas which their font lacks. `own` are the characters of a font of the user. */
export function findMissingSymbols(
    { literal, commands }: FormulaCharacters,
    own?: Parameters<typeof hasCharacter>[0]
): number[] {
    const symbols = literal.filter(code => !isWordInMath(code));
    if (!own) return symbols.filter(code => !hasCharacter(MATH_CHARACTERS, code));

    return [...new Set([...symbols, ...commands])]
        .filter(code => !hasCharacter(own, code) && !hasCharacter(COMPOSED_CHARACTERS, code));
}
