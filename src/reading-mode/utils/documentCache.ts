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

/** Remember what was made of an array of lines, which must not change afterwards. */
export function createLinesCache<Result>(
    create: (lines: string[]) => Result
): (lines: string[]) => Result {
    const results = new WeakMap<string[], { result: Result }>();
    return lines => {
        let entry = results.get(lines);
        if (!entry) {
            entry = { result: create(lines) };
            results.set(lines, entry);
        }
        return entry.result;
    };
}
