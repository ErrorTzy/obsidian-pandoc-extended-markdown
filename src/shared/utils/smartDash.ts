const DASH_RUN_PATTERN = /-{2,}/g;

export interface SmartDashMatch {
    start: number;
    end: number;
    rawText: string;
    renderedText: string;
}

/**
 * Find the runs of dashes which Pandoc replaces. In a source, a backslash takes the first dash
 * off a run. Text without backslashes for escapes has its own ones.
 */
export function findSmartDashMatches(text: string, isSource = true): SmartDashMatch[] {
    const matches: SmartDashMatch[] = [];
    let match: RegExpExecArray | null;

    DASH_RUN_PATTERN.lastIndex = 0;
    while ((match = DASH_RUN_PATTERN.exec(text)) !== null) {
        const skipped = isSource && isEscaped(text, match.index) ? 1 : 0;
        const rawText = match[0].slice(skipped);
        if (rawText.length > 1) {
            matches.push({
                start: match.index + skipped,
                end: match.index + match[0].length,
                rawText,
                renderedText: renderPandocDashRun(rawText)
            });
        }
    }

    return matches;
}

export function renderPandocDashRun(dashRun: string): string {
    let remaining = dashRun.length;
    let rendered = '';

    while (remaining >= 3) {
        rendered += '\u2014';
        remaining -= 3;
    }

    if (remaining === 2) {
        rendered += '\u2013';
    } else if (remaining === 1) {
        rendered += '-';
    }

    return rendered;
}

export function isEscaped(text: string, index: number): boolean {
    let slashCount = 0;
    for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor--) {
        slashCount++;
    }
    return slashCount % 2 === 1;
}
