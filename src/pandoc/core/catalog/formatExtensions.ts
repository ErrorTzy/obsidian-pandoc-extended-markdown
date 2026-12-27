import type {
    FormatExtensionSpec,
    PandocOptionCatalog
} from '../types';

export type FormatExtensionState = 'included' | 'compatible' | 'enabled' | 'incompatible';

export interface ParsedPandocFormat {
    baseFormat: string;
    modifiers: FormatExtensionModifier[];
}

export interface FormatExtensionModifier {
    operator: '+' | '-';
    name: string;
}

export interface FormatExtensionChoice {
    name: string;
    state: FormatExtensionState;
    checked: boolean;
    editable: boolean;
    description?: string;
}

/** Lists the extensions of all formats at once. `pandoc --list-extensions` knows only one format. */
export const EXTENSION_LIST_SCRIPT = `
for _, formats in ipairs { pandoc.readers, pandoc.writers } do
    for format in pairs(formats) do
        local defaults = pandoc.format.extensions(format)
        for _, name in ipairs(pandoc.format.all_extensions(format)) do
            print(format .. ' ' .. (defaults[name] and '+' or '-') .. name)
        end
    end
end`;

/** Reads the output of `EXTENSION_LIST_SCRIPT`: `gfm +footnotes` or `gfm -smart` on each line. */
export function parseExtensionList(text: string): Record<string, FormatExtensionSpec[]> {
    const formats: Record<string, Map<string, FormatExtensionSpec>> = {};
    for (const [, format, operator, name] of text.matchAll(/^(\S+) ([+-])(\S+)\s*$/gm)) {
        // Many formats can be read and written, and are in the list twice.
        (formats[format] ??= new Map()).set(name, { name, defaultEnabled: operator === '+' });
    }
    return Object.fromEntries(Object.entries(formats).map(([format, specs]) => [format, [...specs.values()]]));
}

/**
 * Splits a format like Pandoc does. A reader or writer in Lua is a file, and what is before the
 * extension of its name is no extension of the format: `/my-dir/reader.lua-smart`.
 */
export function parsePandocFormatValue(value: string): ParsedPandocFormat {
    const trimmed = value.trim();
    const firstModifier = findFirstModifier(trimmed);
    if (firstModifier < 0) {
        return {
            baseFormat: trimmed,
            modifiers: []
        };
    }

    return {
        baseFormat: trimmed.slice(0, firstModifier),
        modifiers: parseFormatModifiers(trimmed.slice(firstModifier))
    };
}

/** The name of a variable is no place for an extension either. */
function findFirstModifier(format: string): number {
    const fileName = Math.max(format.lastIndexOf('/'), format.lastIndexOf('\\')) + 1;
    const extension = format.indexOf('.', fileName) < 0 ? 0 : format.lastIndexOf('.');
    for (const match of format.slice(extension).matchAll(/\$\{[^}]*\}|[+-]/g)) {
        if (match[0].length === 1) return extension + match.index;
    }
    return -1;
}

export function getFormatExtensionChoices(
    catalog: PandocOptionCatalog,
    formatValue: string
): FormatExtensionChoice[] {
    const parsed = parsePandocFormatValue(formatValue);
    const specs = catalog.formatExtensions[parsed.baseFormat] ?? [];
    const modifierMap = new Map(parsed.modifiers.map(modifier => [modifier.name, modifier.operator]));
    const known = new Set(specs.map(spec => spec.name));
    const choices = specs.map(spec => {
        const operator = modifierMap.get(spec.name);
        const enabled = operator === '+' || (operator !== '-' && spec.defaultEnabled);
        const editable = !spec.defaultEnabled;

        return {
            name: spec.name,
            state: extensionState(spec, operator),
            checked: enabled,
            editable,
            description: catalog.extensionDescriptions[spec.name]
        };
    });

    for (const modifier of parsed.modifiers) {
        if (known.has(modifier.name)) continue;
        choices.push({
            name: modifier.name,
            state: 'incompatible',
            checked: modifier.operator === '+',
            editable: false,
            description: catalog.extensionDescriptions[modifier.name]
        });
    }

    return choices.sort((a, b) => stateOrder(a.state) - stateOrder(b.state) || a.name.localeCompare(b.name));
}

function parseFormatModifiers(text: string): FormatExtensionModifier[] {
    const modifiers: FormatExtensionModifier[] = [];
    const pattern = /([+-])([^+-]+)/g;
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(text)) !== null) {
        modifiers.push({
            operator: match[1] as '+' | '-',
            name: match[2]
        });
    }

    return modifiers;
}

function extensionState(
    spec: FormatExtensionSpec,
    operator: '+' | '-' | undefined
): FormatExtensionState {
    if (spec.defaultEnabled) return 'included';
    if (operator === '+') return 'enabled';
    return 'compatible';
}

function stateOrder(state: FormatExtensionState): number {
    if (state === 'compatible' || state === 'enabled') return 0;
    if (state === 'included') return 1;
    return 2;
}
