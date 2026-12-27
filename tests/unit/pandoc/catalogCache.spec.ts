import { describe, expect, it, jest } from '@jest/globals';

import { createCatalogCache } from '../../../src/pandoc/gui/obsidian/workspace/catalogCache';
import { FORMAT_EXTENSION_CATALOG } from './catalogFixture';

const PATH = '.obsidian/plugins/pem/pandoc-options-cache.json';

function createPlugin(files: Record<string, string>, version = '1.0.0') {
    const adapter = {
        read: async (path: string) => {
            if (path in files) return files[path];
            throw new Error('ENOENT');
        },
        write: async (path: string, content: string) => {
            files[path] = content;
        }
    };
    return { app: { vault: { adapter } }, manifest: { id: 'pem', dir: '.obsidian/plugins/pem', version } } as never;
}

describe('cache of the options of Pandoc', () => {
    it('keeps them for one version of Pandoc and of the plugin', async () => {
        const files: Record<string, string> = {};
        await createCatalogCache(createPlugin(files)).write('3.14', FORMAT_EXTENSION_CATALOG);

        expect(Object.keys(files)).toEqual([PATH]);
        expect(await createCatalogCache(createPlugin(files)).read('3.14')).toEqual(FORMAT_EXTENSION_CATALOG);
        expect(await createCatalogCache(createPlugin(files)).read('3.15')).toBeUndefined();
        expect(await createCatalogCache(createPlugin(files, '1.0.1')).read('3.14')).toBeUndefined();
    });

    it.each<Record<string, string>>([{}, { [PATH]: '{"key": "plug' }, { [PATH]: 'null' }])('is empty with the files %j', async files => {
        expect(await createCatalogCache(createPlugin(files)).read('3.14')).toBeUndefined();
    });

    it('does not fail if the file cannot be written', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        const plugin = { app: { vault: { adapter: {} } }, manifest: { id: 'pem', dir: 'x', version: '1' } } as never;

        await createCatalogCache(plugin).write('3.14', FORMAT_EXTENSION_CATALOG);

        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});
