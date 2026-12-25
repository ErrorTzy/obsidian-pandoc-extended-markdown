/** Converts the letters and Roman numerals of list markers. */

/** From the highest value to the lowest, as they are written in this order. */
const ROMAN_NUMERALS: readonly (readonly [value: number, numeral: string])[] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
    [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
    [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']
];

export function letterToNumber(letter: string): number {
    return letter.toUpperCase().charCodeAt(0) - 'A'.charCodeAt(0) + 1;
}

export function romanToNumber(roman: string): number {
    let rest = roman.toLowerCase();
    let total = 0;
    while (rest) {
        // The two-letter numerals are above the letters which they start with.
        const [value, numeral] = ROMAN_NUMERALS.find(([, text]) => rest.startsWith(text)) ?? [0, rest[0]];
        total += value;
        rest = rest.slice(numeral.length);
    }
    return total;
}

export function numberToRoman(number: number, isUpperCase: boolean): string {
    let rest = number;
    let roman = '';
    for (const [value, numeral] of ROMAN_NUMERALS) {
        roman += numeral.repeat(Math.floor(rest / value));
        rest %= value;
    }
    return isUpperCase ? roman.toUpperCase() : roman;
}
