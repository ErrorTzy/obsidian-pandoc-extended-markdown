import type { ExportVariables } from '../export/types';

export interface TemplateVariableContext {
    variables: ExportVariables & Record<string, unknown>;
    builtInNames: string[];
    runtimeEnvNames: string[];
}

export const TEMPLATE_VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** `runtimeEnv` is empty unless the user allows to show it. */
export function buildTemplateVariableContext(
    variables: ExportVariables,
    runtimeEnv: Record<string, string> = {}
): TemplateVariableContext {
    const builtInNames = validVariableNames(variables);
    const envVariables = runtimeEnvVariables(runtimeEnv);

    return {
        variables: { ...envVariables, ...variables },
        builtInNames,
        runtimeEnvNames: validVariableNames(envVariables)
            .filter(name => !builtInNames.includes(name))
            .sort((a, b) => a.localeCompare(b))
    };
}

export function templateVariableNames(context: TemplateVariableContext): string[] {
    return [...context.builtInNames, ...context.runtimeEnvNames];
}

/** The process environment as template variables, with `HOME` and `PATH` on Windows too. */
export function runtimeEnvVariables(env: Record<string, string>): Record<string, string> {
    const result = { ...env };
    if (!result.HOME && result.USERPROFILE) result.HOME = result.USERPROFILE;
    if (!result.PATH && result.Path) result.PATH = result.Path;

    return result;
}

function validVariableNames(variables: Record<string, unknown>): string[] {
    return Object.keys(variables)
        .filter(name => TEMPLATE_VARIABLE_NAME.test(name))
        .filter(name => variables[name] !== undefined && variables[name] !== null);
}
