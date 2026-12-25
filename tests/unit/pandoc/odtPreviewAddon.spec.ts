import { createHash } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { zipSync } from 'fflate';

import {
    findWebOdfScript,
    installOdtPreviewAddon,
    removeOdtPreviewAddon,
    WEBODF_ADDON_VERSION
} from '../../../src/pandoc/gui/obsidian/workspace/odtPreviewAddon';

function sha256(data: Uint8Array): string {
    return createHash('sha256').update(data).digest('hex');
}

describe('ODT preview add-on installer', () => {
    it('installs a verified archive into add-on storage', async () => {
        const archive = zipSync({
            [`webodf.js-${WEBODF_ADDON_VERSION}/webodf.js`]: Buffer.from('window.webodf = {};')
        });
        const installPath = `/addons/webodf-${WEBODF_ADDON_VERSION}`;
        const written = new Map<string, string>();

        const result = await installOdtPreviewAddon({
            installDir: '/addons',
            expectedSha256: sha256(archive),
            download: async () => archive,
            files: {
                writeFile: async (path, data) => {
                    written.set(path, Buffer.from(data).toString('utf8'));
                },
                remove: async () => undefined,
                sha256: async data => sha256(data)
            }
        });

        expect(result).toMatchObject({
            enabled: true,
            status: 'installed',
            version: WEBODF_ADDON_VERSION,
            installPath
        });
        expect(written.get(findWebOdfScript(result)!)).toBe('window.webodf = {};');
        expect(findWebOdfScript({ ...result, enabled: false })).toBeUndefined();
        expect(findWebOdfScript({ ...result, status: 'failed' })).toBeUndefined();
    });

    it('records a failed state when checksum verification fails', async () => {
        const result = await installOdtPreviewAddon({
            installDir: '/addons',
            expectedSha256: 'not-a-real-checksum',
            download: async () => Buffer.from('bad archive'),
            files: {
                writeFile: async () => undefined,
                remove: async () => undefined,
                sha256: async data => sha256(data)
            }
        });

        expect(result.status).toBe('failed');
        expect(result.enabled).toBe(false);
        expect(result.lastError).toContain('checksum');
    });

    it('removes installed add-on data', async () => {
        const removed: string[] = [];
        const result = await removeOdtPreviewAddon({
            enabled: true,
            status: 'installed',
            installPath: '/addons/webodf-test'
        }, {
            remove: async path => {
                removed.push(path);
            }
        });

        expect(result.status).toBe('not-installed');
        expect(result.enabled).toBe(false);
        expect(removed).toEqual(['/addons/webodf-test']);
    });
});
