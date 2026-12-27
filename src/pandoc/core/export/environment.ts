import { getExportTemplateVariableNames, renderExportTemplate } from '../templates/template';
import { runtimeEnvVariables } from '../templates/templateVariables';
import type { PandocPlatformInfo } from '../ports';
import type { ExportVariables } from './types';

const DEFAULT_ENV: Record<string, string> = {
    HOME: '${HOME}',
    PATH: '${PATH}',
    // After the folder of the plugin come those which the system names, or else those of TeX itself.
    TEXINPUTS: '${pluginDir}/textemplate/:${TEXINPUTS}'
};

interface EnvVariable {
    name: string;
    value: string;
}

/**
 * The variables of the user win over those of the platform, and these over the defaults. In a value,
 * the name of its own variable stands for what the variable had so far: in the system, and then by
 * default. So `/opt/pandoc/bin:${PATH}` adds to the search path, and does not replace it.
 *
 * Windows ignores the case of the names and spells the search path `Path`, so that there the values
 * of `Path` and `PATH` are one variable.
 */
export function buildPandocEnv(
    userEnv: Record<string, string>,
    variables: Partial<ExportVariables>,
    platformEnv: Record<string, string>,
    runtimeEnv: Record<string, string>,
    { os }: PandocPlatformInfo = { os: 'unknown' }
): Record<string, string> {
    const toKey = (name: string) => os === 'windows' ? name.toUpperCase() : name;
    const systemVariables = runtimeEnvVariables(runtimeEnv);
    const system = new Map(Object.entries(systemVariables).map(([name, value]) => [toKey(name), value]));
    const env = new Map<string, EnvVariable>();

    const set = (name: string, template: string, isDefault: boolean) => {
        const key = toKey(name);
        const before = env.get(key);
        const own = before?.value ?? system.get(key) ?? '';
        const known = { ...systemVariables, [key]: own, [before?.name ?? name]: own, [name]: own, ...variables };
        // A default with an unknown variable would give Pandoc the text `${name}` as a value.
        if (isDefault && getExportTemplateVariableNames(template).some(used => isUnknown(known[used]))) return;

        const value = renderExportTemplate(template, known);
        // The first spelling stays, as the plugin itself reads `PATH`.
        if (value || !isDefault) env.set(key, { name: before?.name ?? name, value });
    };

    for (const [name, template] of Object.entries({ ...DEFAULT_ENV, ...platformEnv })) set(name, template, true);
    for (const [name, template] of Object.entries(userEnv)) set(name, template, false);

    return Object.fromEntries([...env.values()].map(({ name, value }) => [name, value]));
}

function isUnknown(value: unknown): boolean {
    return value === undefined || value === null;
}
