import { describe, expect, it, jest } from '@jest/globals';

import { readdirSync, readFileSync } from 'fs';

import { releaseBundledPandocLuaFilters, releaseBundledStyles } from '../../../src/pandoc/gui/obsidian/workspace/resources';

describe('Pandoc Lua filter resources', () => {
    it('writes bundled filters into the plugin lua_filter directory', async () => {
        const adapter = {
            exists: jest.fn<() => Promise<boolean>>().mockResolvedValue(false),
            mkdir: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
            write: jest.fn<() => Promise<void>>().mockResolvedValue(undefined)
        };

        await releaseBundledPandocLuaFilters({
            app: {
                vault: { adapter }
            } as any,
            manifest: {
                id: 'pandoc-extended-markdown',
                dir: '.obsidian/plugins/pandoc-extended-markdown'
            } as any
        });

        expect(adapter.mkdir).toHaveBeenCalledWith(
            '.obsidian/plugins/pandoc-extended-markdown/lua_filter'
        );
        expect(adapter.write).toHaveBeenCalledWith(
            '.obsidian/plugins/pandoc-extended-markdown/lua_filter/CustomLabelSupport.lua',
            '-- mocked lua filter'
        );
        expect(adapter.write).toHaveBeenCalledWith(
            '.obsidian/plugins/pandoc-extended-markdown/lua_filter/CustomLabelReader.lua',
            '-- mocked lua filter'
        );
        expect(adapter.write).toHaveBeenCalledWith(
            '.obsidian/plugins/pandoc-extended-markdown/lua_filter/CustomLabelList.lua',
            '-- mocked lua filter'
        );
        expect(adapter.write).toHaveBeenCalledWith(
            '.obsidian/plugins/pandoc-extended-markdown/lua_filter/FencedDivExtendedSyntax.lua',
            '-- mocked lua filter'
        );
    });
});

describe('citation styles', () => {
    it('are written into the plugin folder if they are missing or have changed', async () => {
        const dir = '.obsidian/plugins/pem/csl';
        const files = new Map([[dir, ''], [`${dir}/apa.csl`, 'old'], [`${dir}/ieee.csl`, readFileSync('csl/ieee.csl', 'utf8')]]);
        const write = jest.fn(async (path: string, text: string) => void files.set(path, text));
        const adapter = {
            exists: async (path: string) => files.has(path),
            read: async (path: string) => files.get(path),
            mkdir: jest.fn(),
            write
        };

        const plugin = { app: { vault: { adapter } }, manifest: { id: 'pem', dir: '.obsidian/plugins/pem' } } as never;
        await releaseBundledStyles(plugin);

        for (const file of readdirSync('csl').filter(name => name.endsWith('.csl'))) {
            expect(files.get(`${dir}/${file}`)).toBe(readFileSync(`csl/${file}`, 'utf8'));
        }
        expect(files.get(`${dir}/sample-en.md`)).toContain('[@rudin, p. 89]');
        expect(write).not.toHaveBeenCalledWith(`${dir}/ieee.csl`, expect.anything());
        write.mockClear();
        await releaseBundledStyles(plugin);
        expect(write).not.toHaveBeenCalled();
    });
});
