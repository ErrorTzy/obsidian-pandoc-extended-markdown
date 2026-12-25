import { renderExportTemplate } from '../templates/template';
import { runtimeEnvVariables } from '../templates/templateVariables';
import type { ExportVariables } from './types';

const DEFAULT_ENV: Record<string, string> = {
    HOME: '${HOME}',
    PATH: '${PATH}',
    TEXINPUTS: '${pluginDir}/textemplate/:'
};

export function buildPandocEnv(
    userEnv: Record<string, string> | undefined,
    variables: Partial<ExportVariables>,
    platformEnv: Record<string, string> = {},
    runtimeEnv?: Record<string, string | undefined>
): Record<string, string> {
    const templateVariables = { ...runtimeEnvVariables(runtimeEnv), ...variables };
    const merged = {
        ...DEFAULT_ENV,
        ...platformEnv,
        ...(userEnv ?? {})
    };

    return Object.fromEntries(
        Object.entries(merged).map(([key, value]) => [
            key,
            renderExportTemplate(value, templateVariables)
        ])
    );
}
