import { stringifyTemplateValue, TEMPLATE_VARIABLE } from './template';
import type { PandocPlatformInfo } from '../ports';

/** A command for the shell of the platform, with the values of its variables in the environment. */
export interface ShellCommand {
    command: string;
    env: Record<string, string>;
}

/**
 * The Command Prompt of Windows puts the value of `%name%` into the text of the command before it
 * reads it. These end the double quotes around it, so that the rest of the value would be a command.
 */
const BREAKS_QUOTES = ['"', '\r', '\n'];
/** Outside of double quotes, these are parts of a command too. */
const BREAKS_COMMAND = [...BREAKS_QUOTES, '&', '|', '<', '>', '^', '(', ')'];
const CHARACTER_NAMES: Record<string, string> = { '\r': 'a line break', '\n': 'a line break' };

/**
 * Makes the command of a preset for the shell. The values of the variables are never a part of its
 * text, as the name of a note could then run a program: the shell reads them from its environment.
 * Returns a message instead if the shell of the platform cannot take a value safely.
 */
export function buildShellCommand(
    template: string,
    variables: Record<string, unknown>,
    { os }: PandocPlatformInfo
): ShellCommand | { error: string } {
    const env: Record<string, string> = {};
    let error: string | undefined;
    const command = template.replace(TEMPLATE_VARIABLE, (match, name: string, index: number) => {
        const value = variables[name];
        // The shell knows more names than the plugin, such as those of its own environment.
        if (value === undefined || value === null) return match;

        env[name] = stringifyTemplateValue(value);
        // In single quotes, a POSIX shell takes the name as text. The quotes end for the variable.
        if (os !== 'windows') return isInSingleQuotes(template, index) ? `'"${match}"'` : match;
        error ??= describeWindowsProblem(name, env[name], isInDoubleQuotes(template, index));
        return `%${name}%`;
    });

    return error === undefined ? { command, env } : { error };
}

function describeWindowsProblem(name: string, value: string, isQuoted: boolean): string | undefined {
    const found = (isQuoted ? BREAKS_QUOTES : BREAKS_COMMAND).find(character => value.includes(character));
    if (found === undefined) return undefined;

    const advice = BREAKS_QUOTES.includes(found) ? '' : ` Write "\${${name}}" in double quotes.`;
    return `The command of this preset cannot run: the value of \${${name}} has ${CHARACTER_NAMES[found] ?? found}, ` +
        `which the Command Prompt would read as a part of the command.${advice}`;
}

/** As a POSIX shell reads: in single quotes all is text, and elsewhere a backslash takes the meaning of a quote. */
function isInSingleQuotes(command: string, end: number): boolean {
    let quote = '';
    for (let index = 0; index < end; index += 1) {
        const character = command[index];
        if (quote === character) quote = '';
        else if (quote === "'") continue;
        else if (character === '\\') index += 1;
        else if (!quote && (character === "'" || character === '"')) quote = character;
    }
    return quote === "'";
}

/** As the Command Prompt counts: a caret takes the meaning of a quote which is not in quotes. */
function isInDoubleQuotes(command: string, end: number): boolean {
    let isQuoted = false;
    for (let index = 0; index < end; index += 1) {
        if (command[index] === '^' && !isQuoted) index += 1;
        else if (command[index] === '"') isQuoted = !isQuoted;
    }
    return isQuoted;
}
