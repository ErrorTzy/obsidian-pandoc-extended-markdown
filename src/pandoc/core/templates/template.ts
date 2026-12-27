import { ExportVariables } from '../export/types';

/** Captures the name, so that `split` gives the names between the texts. */
export const TEMPLATE_VARIABLE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function getExportTemplateVariableNames(template: string): string[] {
    return Array.from(template.matchAll(TEMPLATE_VARIABLE), match => match[1]);
}

export function renderExportTemplate(
    template: string,
    variables: Partial<ExportVariables> & Record<string, unknown>
): string {
    return template.replace(TEMPLATE_VARIABLE, (match, name: string) => {
        const value = variables[name];
        if (value === undefined || value === null) {
            return match;
        }

        return stringifyTemplateValue(value);
    });
}

export function renderExportTemplates(
    values: string[] | undefined,
    variables: ExportVariables
): string[] {
    return (values ?? [])
        .map(value => renderExportTemplate(value, variables))
        .filter(value => value.length > 0);
}

/** A value as text: properties of the note become JSON. */
export function stringifyTemplateValue(value: unknown): string {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return value.toString();
    }

    return JSON.stringify(value);
}
