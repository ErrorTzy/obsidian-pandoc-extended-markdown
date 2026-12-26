import type { ProfileOptionRow } from '../types';

/** Options of one group win over each other, or run one after the other, so that their order counts. */
const GROUPS: Array<[group: string, options: RegExp]> = [
    ['filter', /^(?:-F|--filter|-C|--citeproc)$/],
    ['lua filter', /^(?:-L|--lua-filter)$/],
    ['math', /^--(?:mathjax|mathml|webtex|katex|gladtex|math-method)$/]
];
const NAMED_VALUE = /^(?:-V|--variable|-M|--metadata)$/;
/** What such a file sets also depends on the options around it. */
const DEFAULTS = /^(?:-d|--defaults)$/;

/** Brings rows into an order which only differs if the command does something else. */
export function sortIndependentRows(rows: ProfileOptionRow[]): ProfileOptionRow[] {
    if (rows.some(({ key }) => DEFAULTS.test(key))) return rows;
    const groups = new Map(rows.map(row => [row, groupOf(row)]));
    return [...rows].sort((a, b) => {
        const [groupA, groupB] = [groups.get(a)!, groups.get(b)!];
        if (groupA === groupB) return 0;
        return groupA < groupB ? -1 : 1;
    });
}

function groupOf({ key, value }: ProfileOptionRow): string {
    const group = GROUPS.find(([, options]) => options.test(key));
    if (group) return group[0];
    return NAMED_VALUE.test(key) ? `${key} ${/^[^=:]*/.exec(value)![0]}` : key;
}
