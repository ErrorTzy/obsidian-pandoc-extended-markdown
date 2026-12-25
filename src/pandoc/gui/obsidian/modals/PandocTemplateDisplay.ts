import {
    renderExportTemplate,
    TEMPLATE_VARIABLE
} from '../../../core';
import type { TemplateVariableContext } from '../../../core';

export interface ValueDisplayPart {
    text: string;
    muted: boolean;
}

export interface VariableSuggestion {
    name: string;
    value: string;
}

/** Fills in the variables of a template; `fadeVaultDir` mutes the vault folder in front of their paths. */
export function templateDisplayParts(
    template: string,
    variables: TemplateVariableContext['variables'],
    fadeVaultDir = false
): ValueDisplayPart[] {
    const parts: ValueDisplayPart[] = [];

    // The captured names are the odd pieces of the split.
    template.split(TEMPLATE_VARIABLE).forEach((piece, index) => {
        if (index % 2 === 0) {
            appendDisplayPart(parts, piece, false);
            return;
        }

        const value = renderExportTemplate(`\${${piece}}`, variables);
        const muted = fadeVaultDir && piece !== 'vaultDir' ? vaultPrefix(value, variables.vaultDir) : '';
        appendDisplayPart(parts, muted, true);
        appendDisplayPart(parts, value.slice(muted.length), false);
    });

    return parts;
}

export function getVariableSuggestions(
    query: string,
    context: TemplateVariableContext
): VariableSuggestion[] {
    const lowerQuery = query.toLowerCase();
    return [
        ...context.builtInNames,
        ...context.runtimeEnvNames
    ]
        .filter(name => name.toLowerCase().startsWith(lowerQuery))
        .map(name => ({
            name,
            value: renderExportTemplate(`\${${name}}`, context.variables)
        }));
}

function vaultPrefix(path: string, vaultDir: string): string {
    if (!vaultDir || !path.startsWith(vaultDir)) return '';
    if (path === vaultDir) return path;

    return /^[\\/]/.test(path.slice(vaultDir.length)) ? path.slice(0, vaultDir.length + 1) : '';
}

function appendDisplayPart(parts: ValueDisplayPart[], text: string, muted: boolean): void {
    if (!text) return;
    const previous = parts[parts.length - 1];
    if (previous?.muted === muted) {
        previous.text += text;
        return;
    }

    parts.push({ text, muted });
}
