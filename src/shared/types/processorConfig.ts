import { SettingSwitches, isFencedDivExtrasEnabled, readSwitches } from './settingsTypes';

/** The settings which Reading mode needs, from the plugin and from Obsidian. */
export interface ProcessorConfig extends SettingSwitches {
    /** Whether a single line break does not start a new line. */
    strictLineBreaks: boolean;
}

export function createProcessorConfig(
    vaultConfig: { strictLineBreaks?: boolean },
    settings: Partial<SettingSwitches>
): ProcessorConfig {
    return {
        ...readSwitches(settings),
        enableFencedDivExtras: isFencedDivExtrasEnabled(settings),
        strictLineBreaks: vaultConfig.strictLineBreaks ?? false
    };
}
