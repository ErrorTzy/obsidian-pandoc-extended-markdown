import { createDocumentCache } from '../../../src/reading-mode/utils/documentCache';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';

describe('createDocumentCache', () => {
    const config = createProcessorConfig({}, {});

    it('creates one result per text and configuration', () => {
        const create = jest.fn((text: string) => ({ text }));
        const get = createDocumentCache(create);
        const first = get('a', config);

        expect(get('a', { ...config })).toBe(first);
        expect(get('b', config)).toEqual({ text: 'b' });
        expect(get('a', { ...config, enableSmallCaps: false })).not.toBe(first);
        expect(create).toHaveBeenCalledTimes(3);
    });

    it('forgets the text which was not used for the longest time', () => {
        const create = jest.fn((text: string) => text);
        const get = createDocumentCache(create);
        ['a', 'b', 'c', 'd', 'a', 'e'].forEach(text => get(text, config));
        create.mockClear();

        get('a', config);
        expect(create).not.toHaveBeenCalled();
        get('b', config);
        expect(create).toHaveBeenCalledTimes(1);
    });
});
