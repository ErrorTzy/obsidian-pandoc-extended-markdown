/** The state of a task, or null for an item without a checkbox. */
export type TaskState = 'unchecked' | 'checked' | null;

export interface TaskCheckboxPrefix {
    /** The spaces after the marker with the checkbox in them, whose `x` is lowercase. */
    spaces: string;
    content: string;
    taskState: Exclude<TaskState, null>;
    leadingSpaces: string;
    trailingSpaces: string;
    checkboxOffset: number;
    contentOffset: number;
    sourceCharacter: ' ' | 'x' | 'X';
}

const TASK_CHECKBOX_PREFIX = /^(\s+)\[([ xX])\](?:(\s+)(.*))?$/;

export function parseTaskCheckboxPrefix(
    markerSpaces: string,
    content: string
): TaskCheckboxPrefix | null {
    const match = `${markerSpaces}${content}`.match(TASK_CHECKBOX_PREFIX);
    if (!match) {
        return null;
    }

    const leadingSpaces = match[1];
    const sourceCharacter = match[2] as TaskCheckboxPrefix['sourceCharacter'];
    const trailingSpaces = match[3] ?? '';
    const taskState = sourceCharacter.toLowerCase() === 'x' ? 'checked' : 'unchecked';
    return {
        spaces: `${leadingSpaces}[${taskState === 'checked' ? 'x' : ' '}]${trailingSpaces}`,
        content: match[4] ?? '',
        taskState,
        leadingSpaces,
        trailingSpaces,
        checkboxOffset: leadingSpaces.length,
        contentOffset: leadingSpaces.length + 3 + trailingSpaces.length,
        sourceCharacter
    };
}

export function stripTaskCheckboxFromContent(content: string): string {
    return parseTaskCheckboxPrefix(' ', content)?.content ?? content;
}
