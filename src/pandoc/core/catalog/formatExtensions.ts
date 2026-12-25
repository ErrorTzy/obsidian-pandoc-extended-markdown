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

/** Reads the output of `pandoc --list-extensions=FORMAT`: `+footnotes` or `-alerts` on each line. */
export function parseExtensionListOutput(text: string): FormatExtensionSpec[] {
    return Array.from(text.matchAll(/^\s*([+-])(\S+)\s*$/gm), ([, operator, name]) => ({
        name,
        defaultEnabled: operator === '+'
    }));
}

export function parsePandocFormatValue(value: string): ParsedPandocFormat {
    const trimmed = value.trim();
    const firstModifier = trimmed.search(/[+-]/);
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
        const name = match[2].trim();
        if (!name) continue;
        modifiers.push({
            operator: match[1] as '+' | '-',
            name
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
