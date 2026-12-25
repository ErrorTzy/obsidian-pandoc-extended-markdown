import { createOptionSpecs, parseOptionName } from './optionSpecs';
import type { OptionName } from './optionSpecs';
import type { OptionSpec } from '../types';

/** Reads the output of `pandoc --help`, which has one option on each line and no descriptions. */
export function parsePandocHelp(text: string): OptionSpec[] {
    return text
        .split(/\r?\n/)
        .filter(line => line.trimStart().startsWith('-'))
        .flatMap(line => createOptionSpecs(line
            .split(/,\s+|\s{2,}/)
            .map(parseOptionName)
            .filter((name): name is OptionName => name !== undefined)));
}
