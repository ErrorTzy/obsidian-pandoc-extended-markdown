import { SettingSwitches, isFencedDivExtrasEnabled, readSwitches } from './settingsTypes';

/** All switches as Reading mode uses them, where the extras of fenced divs are off without the divs. */
export type ProcessorConfig = SettingSwitches;

export function createProcessorConfig(settings: Partial<SettingSwitches>): ProcessorConfig {
    return {
        ...readSwitches(settings),
        enableFencedDivExtras: isFencedDivExtrasEnabled(settings)
    };
}
