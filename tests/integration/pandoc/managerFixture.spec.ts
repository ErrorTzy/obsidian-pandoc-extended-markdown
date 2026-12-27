/**
 * @jest-environment node
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import { copyPluginFiles, createRealManager, createRealPlugin, PLUGIN_DIR } from './managerFixture';

const ROOT = resolve(__dirname, '../../..');

describe('the manager of the integration specs', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'pandoc fixture '));
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
        jest.restoreAllMocks();
    });

    it('reads the Lua filters of the repository, and does not write those of Jest over them', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        copyPluginFiles(dir, 'lua_filter');

        const manager = createRealManager(dir);
        await manager.citationFiles.planContext().filesReady;

        expect(warn).not.toHaveBeenCalled();
        expect(readdirSync(join(dir, PLUGIN_DIR))).toEqual(['lua_filter']);
        for (const name of readdirSync(join(ROOT, 'lua_filter'))) {
            expect(readFileSync(join(dir, PLUGIN_DIR, 'lua_filter', name), 'utf8'))
                .toBe(readFileSync(join(ROOT, 'lua_filter', name), 'utf8'));
        }
    });

    it('has the properties of the note and the settings of the spec', () => {
        const plugin = createRealPlugin(dir, { properties: { lang: 'de' }, settings: { env: { A: 'b' } } });

        expect(plugin.app.metadataCache.getCache('note.md')?.frontmatter).toEqual({ lang: 'de' });
        expect(plugin.settings.pandocExport).toMatchObject({ enabled: true, afterExport: 'message', env: { A: 'b' } });
    });
});
