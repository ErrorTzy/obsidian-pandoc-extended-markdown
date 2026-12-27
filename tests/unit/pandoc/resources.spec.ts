import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'obsidian';

import { readdirSync, readFileSync } from 'fs';

import {
    releaseBundledPandocLuaFilters,
    releaseBundledStyles,
    releaseExportFiles,
    releaseFilesAtStart
} from '../../../src/pandoc/gui/obsidian/workspace/resources';

const DIR = '.obsidian/plugins/pem';
const FILTERS = [
    'CustomLabelSupport.lua', 'CustomLabelReader.lua', 'CustomLabelList.lua', 'FencedDivExtendedSyntax.lua',
    'CitationOutput.lua', 'SlideTables.lua'
];

/** The folder of the plugin in a vault. Each start of Obsidian has another plugin object. */
function createVault(initial: Record<string, string> = {}) {
    const files = new Map(Object.entries(initial));
    const write = jest.fn(async (path: string, text: string) => void files.set(path, text));
    const adapter = {
        exists: jest.fn(async (path: string) => files.has(path)),
        read: async (path: string) => files.get(path),
        mkdir: jest.fn(async (path: string) => void files.set(path, '')),
        write
    };
    const load = () => ({ app: { vault: { adapter } }, manifest: { id: 'pem', dir: DIR } }) as never;
    return { adapter, files, load, write };
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 20));

describe('Pandoc Lua filter resources', () => {
    it('writes bundled filters into the plugin lua_filter directory', async () => {
        const { adapter, load, write } = createVault();
        await releaseBundledPandocLuaFilters(load());

        expect(adapter.mkdir).toHaveBeenCalledWith(`${DIR}/lua_filter`);
        expect(write.mock.calls).toEqual(FILTERS.map(name => [`${DIR}/lua_filter/${name}`, '-- mocked lua filter']));
    });

    it('writes only the filters which are missing or have changed, so that the files stay as old as they are', async () => {
        const { load, write } = createVault({
            [`${DIR}/lua_filter`]: '',
            ...Object.fromEntries(FILTERS.map(name => [`${DIR}/lua_filter/${name}`, '-- mocked lua filter'])),
            [`${DIR}/lua_filter/SlideTables.lua`]: '-- of the last version'
        });
        await releaseBundledPandocLuaFilters(load());
        expect(write.mock.calls).toEqual([[`${DIR}/lua_filter/SlideTables.lua`, '-- mocked lua filter']]);

        write.mockClear();
        await releaseBundledPandocLuaFilters(load());
        expect(write).not.toHaveBeenCalled();
    });
});

describe('citation styles', () => {
    it('are written into the plugin folder if they are missing or have changed', async () => {
        const dir = `${DIR}/csl`;
        const { files, load, write } = createVault({
            [dir]: '', [`${dir}/apa.csl`]: 'old', [`${dir}/ieee.csl`]: readFileSync('csl/ieee.csl', 'utf8')
        });
        await releaseBundledStyles(load());

        for (const file of readdirSync('csl').filter(name => name.endsWith('.csl'))) {
            expect(files.get(`${dir}/${file}`)).toBe(readFileSync(`csl/${file}`, 'utf8'));
        }
        expect(files.get(`${dir}/sample-en.md`)).toContain('[@rudin, p. 89]');
        expect(write).not.toHaveBeenCalledWith(`${dir}/ieee.csl`, expect.anything());
        write.mockClear();
        await releaseBundledStyles(load());
        expect(write).not.toHaveBeenCalled();
    });
});

describe('the files for Pandoc at the start of the plugin', () => {
    const platform = { ...Platform };

    afterEach(() => {
        Object.assign(Platform, platform);
    });

    it('are the Lua filters, also while the export is off, as they are for the command line too', async () => {
        const { files, load, write } = createVault();
        releaseFilesAtStart(load(), false);
        // The start does not wait for the disk.
        expect(write).not.toHaveBeenCalled();
        await settle();
        expect([...files.keys()].filter(path => path.endsWith('.lua'))).toHaveLength(FILTERS.length);
        expect([...files.keys()].filter(path => path.includes('/csl'))).toEqual([]);
    });

    it('are also the citation styles if the export is on', async () => {
        const { files, load } = createVault();
        releaseFilesAtStart(load(), true);
        await settle();
        expect(files.has(`${DIR}/lua_filter/CitationOutput.lua`)).toBe(true);
        expect(files.has(`${DIR}/csl/apa.csl`)).toBe(true);
    });

    it('are not written on a phone, which has no export', async () => {
        Object.assign(Platform, { isDesktop: false, isMobile: true });
        const { adapter, load, write } = createVault();
        releaseFilesAtStart(load(), true);
        await settle();
        expect(write).not.toHaveBeenCalled();
        expect(adapter.exists).not.toHaveBeenCalled();
    });

    it('are only a message in the console if they cannot be written', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        const { load, write } = createVault();
        write.mockRejectedValue(new Error('The folder is read-only.'));
        releaseFilesAtStart(load(), true);
        await settle();
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});

describe('the files which an export needs', () => {
    it('are written when the export is first used, and looked at once for each start', async () => {
        const { adapter, files, load } = createVault();
        const plugin = load();
        releaseFilesAtStart(plugin, false);
        await Promise.all([releaseExportFiles(plugin), releaseExportFiles(plugin)]);
        expect(files.has(`${DIR}/csl/apa.csl`)).toBe(true);
        expect(files.has(`${DIR}/lua_filter/CitationOutput.lua`)).toBe(true);
        expect(adapter.mkdir).toHaveBeenCalledTimes(2);

        adapter.exists.mockClear();
        await releaseExportFiles(plugin);
        expect(adapter.exists).not.toHaveBeenCalled();
    });

    it('are tried again by the next export after a failure', async () => {
        const { files, load, write } = createVault();
        const plugin = load();
        write.mockRejectedValueOnce(new Error('The disk is full.'));
        await expect(releaseExportFiles(plugin)).rejects.toThrow('The disk is full.');
        await releaseExportFiles(plugin);
        expect(files.has(`${DIR}/csl/apa.csl`)).toBe(true);
        expect([...files.keys()].filter(path => path.endsWith('.lua'))).toHaveLength(FILTERS.length);
    });
});
