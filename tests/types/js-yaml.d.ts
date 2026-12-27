/**
 * The plugin reads YAML with Obsidian. The tests read it with js-yaml, which other packages of the
 * development install and which has no types of its own.
 */
declare module 'js-yaml' {
    export function load(text: string): unknown;
}
