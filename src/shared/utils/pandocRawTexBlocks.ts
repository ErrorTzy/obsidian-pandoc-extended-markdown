import { BracketSyntax, LinePosition, LineSearch } from './lineSearch';
import { getPandocContainerContent } from './pandocListMarkers';
import { isPandocInlineTexCommand } from './pandocTexCommandNames';

const ENVIRONMENT = /^ {0,3}\\begin\{([^}]+)\}/;
/** Only these take an optional argument after a braced one, as in `\newcommand{\x}[1]{...}`. */
const DEFINITION_COMMAND = /^(?:(?:re)?new|provide|Declare)/;
const ARGUMENT_SYNTAX: Record<string, BracketSyntax> = {
    '[': { opening: '[', closing: ']', hasComments: true },
    '{': { opening: '{', closing: '}', hasComments: true },
    '<': { opening: '<', closing: '>', hasComments: true }
};

/** Get the line which closes the environment that starts at `index`. */
export function getRawTexEnvironmentEndIndex(lines: string[], index: number): number | null {
    const environment = lines[index].match(ENVIRONMENT)?.[1];
    const end = environment ? LineSearch.of(lines).findEnvironmentEnd(environment, index) : -1;
    return end < 0 ? null : end;
}

/** A raw command block starts in column zero and contains complete commands. */
export function getRawTexCommandBlockEndIndex(lines: string[], index: number): number | null {
    let content = getPandocContainerContent(lines[index] ?? '');
    let line = index;
    let cursor = 0;
    while (cursor < content.length) {
        const command = content.slice(cursor).match(/^\\([A-Za-z]+)\*?/);
        if (!command || isPandocInlineTexCommand(command[1]) ||
            command[1] === 'begin' || command[1] === 'end' || command[1] === 'and') {
            return null;
        }
        const start = skipCommandParameters(content, cursor + command[0].length, command[1]);
        const end = start === null
            ? null
            : readArguments(lines, { line, offset: start }, content, command[1]);
        if (!end) {
            return null;
        }
        if (end.line !== line) {
            line = end.line;
            content = getPandocContainerContent(lines[line]);
        }
        cursor = end.offset;
        if (cursor === content.length) {
            return line;
        }
        if (content[cursor] !== '\\') {
            return null;
        }
    }
    return null;
}

/** Skip what can stand between a command and its arguments, all of which is on its line. */
function skipCommandParameters(content: string, start: number, name: string): number | null {
    let cursor = start;
    if (name === 'let') {
        const assignment = content.slice(cursor)
            .match(/^[ \t]*\\(?:[A-Za-z]+|.)[ \t]*=?[ \t]*(?:\\(?:[A-Za-z]+|.)|[^\s])/);
        if (!assignment) {
            return null;
        }
        cursor += assignment[0].length;
    }
    if (/^[egx]?def$/.test(name)) {
        while (cursor < content.length && content[cursor] !== '{') {
            cursor++;
        }
    }
    cursor = skipHorizontalSpace(content, cursor);
    const dimension = content.slice(cursor)
        .match(/^=?-?(?:\d+(?:\.\d*)?|\.\d+)(?:pt|pc|in|bp|cm|mm|dd|cc|sp|ex|em|mu|px)?(?=$|[^\w.])/);
    return dimension ? skipHorizontalSpace(content, cursor + dimension[0].length) : cursor;
}

/** Read the arguments at `start`, which can be on several lines each. */
function readArguments(
    lines: string[],
    start: LinePosition,
    startContent: string,
    name: string
): LinePosition | null {
    const search = LineSearch.of(lines);
    let position = start;
    let content = startContent;
    let hasBracedArgument = false;
    while (position.offset < content.length && content[position.offset] in ARGUMENT_SYNTAX) {
        const opening = content[position.offset];
        if (opening === '[' && hasBracedArgument && !DEFINITION_COMMAND.test(name)) {
            return null;
        }
        hasBracedArgument ||= opening === '{';
        const end = search.findBracketEnd(position, content, ARGUMENT_SYNTAX[opening]);
        if (!end) {
            return null;
        }
        if (end.line !== position.line) {
            content = search.content(end.line);
        } else if (opening === '<' &&
            isUnknownOverlay(content.slice(position.offset + 1, end.offset - 1))) {
            return null;
        }
        position = { line: end.line, offset: skipHorizontalSpace(content, end.offset) };
    }
    return position;
}

function isUnknownOverlay(text: string): boolean {
    return /^[A-Za-z]+$/.test(text) &&
        !/^(?:beamer|presentation|trans|handout|article|second)$/.test(text);
}

function skipHorizontalSpace(source: string, start: number): number {
    let cursor = start;
    while (source[cursor] === ' ' || source[cursor] === '\t') {
        cursor++;
    }
    return cursor;
}
