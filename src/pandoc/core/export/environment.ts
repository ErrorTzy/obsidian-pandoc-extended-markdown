import { renderExportTemplate } from '../templates/template';
import { runtimeEnvVariables } from '../templates/templateVariables';
import type { ExportVariables } from './types';

const DEFAULT_ENV: Record<string, string> = {
    HOME: '${HOME}',
    PATH: '${PATH}',
    TEXINPUTS: '${pluginDir}/textemplate/:'
};

/** The variables of the user win over those of the platform, and these over the defaults. */
export function buildPandocEnv(
    userEnv: Record<string, string>,
    variables: Partial<ExportVariables>,
    platformEnv: Record<string, string>,
    runtimeEnv: Record<string, string>
): Record<string, string> {
    const templateVariables = { ...runtimeEnvVariables(runtimeEnv), ...variables };

    return Object.fromEntries(
        Object.entries({ ...DEFAULT_ENV, ...platformEnv, ...userEnv })
            .map(([key, value]) => [key, renderExportTemplate(value, templateVariables)])
    );
}
