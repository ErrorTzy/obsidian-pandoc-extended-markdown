import type { OptionSpec, OptionValueAlternative, OptionValueKind } from '../types';

type OptionValue = Pick<OptionSpec, 'valueKind' | 'valuePlaceholder' | 'valueAlternatives' | 'values'>;

/** Reads what the manual puts behind the name of an option, like `=FILE|URL`, `[=FORMAT]` or ` KEY[=VAL]`. */
export function parseValueSyntax(syntax: string | undefined): OptionValue {
    const valuePlaceholder = expandOptionalParts(syntax?.replace(/^=/, '').trim() ?? '');
    if (!valuePlaceholder) return { valueKind: 'none' };
    if (!valuePlaceholder.includes('|')) {
        return { valueKind: placeholderKind(valuePlaceholder), valuePlaceholder };
    }

    const parts = valuePlaceholder.split('|');
    const literals = parts.filter(part => !isPlaceholder(part));
    const valueAlternatives = [
        ...(literals.length > 0 ? [enumAlternative('ENUM', literals)] : []),
        ...parts.filter(isPlaceholder).map(placeholderAlternative)
    ];
    return {
        valueKind: valueAlternatives[0].valueKind,
        valuePlaceholder,
        valueAlternatives,
        values: literals.length > 0 ? literals : undefined
    };
}

/** Writes optional parts as alternatives: `[=FORMAT]` as `NONE|FORMAT`, `KEY[=VAL]` as `KEY|KEY=VAL`. */
function expandOptionalParts(syntax: string): string {
    const whole = syntax.match(/^\[=?(.*)\]$/);
    if (whole) return joinAlternatives('NONE', expandOptionalParts(whole[1]));
    if (syntax === 'true|false') return 'BOOLEAN';

    const suffix = syntax.match(/^(.+)\[([^\]]+)\]$/);
    return suffix ?
        joinAlternatives(expandOptionalParts(suffix[1]), expandOptionalParts(`${suffix[1]}${suffix[2]}`)) :
        syntax;
}

function joinAlternatives(...alternatives: string[]): string {
    return Array.from(new Set(alternatives)).join('|');
}

/** Placeholders are in capitals. Everything else is a value to type as it is. */
function isPlaceholder(part: string): boolean {
    return /^[A-Z][A-Za-z0-9_.,:=-]*$/.test(part);
}

function placeholderAlternative(placeholder: string): OptionValueAlternative {
    if (placeholder === 'NONE') return { id: 'none', label: 'none', valueKind: 'none' };
    if (placeholder === 'BOOLEAN') return enumAlternative(placeholder, ['true', 'false']);
    return { id: placeholder, label: placeholder, valueKind: placeholderKind(placeholder) };
}

function enumAlternative(id: string, values: string[]): OptionValueAlternative {
    return { id, label: id, valueKind: 'enum', values };
}

function placeholderKind(placeholder: string): OptionValueKind {
    if (placeholder === 'BOOLEAN' || placeholder === 'STYLE') return 'enum';
    if (/FORMAT/.test(placeholder)) return 'format';
    // Not DIRNAME, which is a name inside of an EPUB file.
    if (/^(?:DIR|DIRECTORY)$/.test(placeholder)) return 'directory';
    if (/SEARCHPATH/.test(placeholder)) return 'pathList';
    if (/FILE|SCRIPT|THEMEPATH/.test(placeholder)) return 'file';
    if (/PATH|URL/.test(placeholder)) return 'path';
    // --number-offset takes a list like 1,4.
    if (/NUMBER/.test(placeholder)) return placeholder.includes(',') ? 'string' : 'integer';
    if (/KEY|VAL|JSON/.test(placeholder)) return 'keyValue';
    return 'string';
}
