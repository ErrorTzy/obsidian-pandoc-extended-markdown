const ENVIRONMENT_END = '\\end{';

export function getEnvironmentEnd(name: string): string {
    return `${ENVIRONMENT_END}${name}}`;
}

/**
 * Get the offset of the last `\end{name}` in a text for each name. Corrupted texts can
 * open thousands of environments, which are not worth a search if they never end.
 */
export function getEnvironmentEnds(text: string): Map<string, number> {
    const ends = new Map<string, number>();
    let start = text.indexOf(ENVIRONMENT_END);
    while (start >= 0) {
        const nameStart = start + ENVIRONMENT_END.length;
        const nameEnd = text.indexOf('}', nameStart);
        if (nameEnd < 0) {
            break;
        }
        ends.set(text.slice(nameStart, nameEnd), start);
        start = text.indexOf(ENVIRONMENT_END, nameStart);
    }
    return ends;
}
