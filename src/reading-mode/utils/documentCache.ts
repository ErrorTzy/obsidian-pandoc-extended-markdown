import type { ProcessorConfig } from '../../shared/types/processorConfig';

const CACHE_SIZE = 4;

/**
 * Remember what was made of the latest texts, as all sections of a document share one.
 * Results are shared too, so callers must not change them.
 */
export function createDocumentCache<Result, Config = ProcessorConfig>(
    create: (text: string, config: Config) => Result
): (text: string, config: Config) => Result {
    const cache: Array<{ text: string; configKey: string; result: Result }> = [];
    return (text, config) => {
        const configKey = JSON.stringify(config);
        const index = cache.findIndex(entry =>
            entry.text === text && entry.configKey === configKey);
        const [entry] = index < 0
            ? [{ text, configKey, result: create(text, config) }]
            : cache.splice(index, 1);
        cache.unshift(entry);
        cache.length = Math.min(cache.length, CACHE_SIZE);
        return entry.result;
    };
}
