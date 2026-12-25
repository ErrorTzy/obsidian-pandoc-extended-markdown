import { requestUrl } from 'obsidian';
import { unzipSync } from 'fflate';

import { basename, joinPath } from '../../../core';
import type { OdtPreviewAddonSettings } from '../../../core';

export const WEBODF_ADDON_VERSION = '0.5.9';
const WEBODF_ADDON_URL = `https://webodf.org/download/webodf.js-${WEBODF_ADDON_VERSION}.zip`;
const WEBODF_ADDON_SHA256 = '115d5994f23b6d1503559c7f4e982555ad3f3b6a52383ac8a311d536cb9ad6ca';

export interface OdtPreviewAddonFiles {
    remove(path: string): Promise<void>;
    writeFile(path: string, data: Uint8Array | string): Promise<void>;
    sha256(data: Uint8Array): Promise<string>;
}

export interface OdtPreviewAddonInstallRequest {
    installDir: string;
    files: OdtPreviewAddonFiles;
    download?: (url: string) => Promise<Uint8Array>;
    expectedSha256?: string;
}

export async function installOdtPreviewAddon({
    installDir,
    files,
    download = downloadBytes,
    expectedSha256 = WEBODF_ADDON_SHA256
}: OdtPreviewAddonInstallRequest): Promise<OdtPreviewAddonSettings> {
    const addon = {
        version: WEBODF_ADDON_VERSION,
        checksum: expectedSha256,
        installPath: joinPath(installDir, `webodf-${WEBODF_ADDON_VERSION}`)
    };

    try {
        const archive = await download(WEBODF_ADDON_URL);
        if (await files.sha256(archive) !== expectedSha256) {
            throw new Error('Downloaded WebODF archive checksum did not match.');
        }

        await files.remove(addon.installPath);
        await extractZip(archive, addon.installPath, files);

        return { ...addon, enabled: true, status: 'installed' };
    } catch (error) {
        return {
            ...addon,
            enabled: false,
            status: 'failed',
            lastError: error instanceof Error ? error.message : String(error)
        };
    }
}

/** The script of the add-on, if it is installed and enabled. */
export function findWebOdfScript(
    { enabled, installPath, status, version }: OdtPreviewAddonSettings
): string | undefined {
    if (!enabled || status !== 'installed' || !installPath) return undefined;
    // The archive of WebODF has one folder with this name.
    return joinPath(installPath, `webodf.js-${version}`, 'webodf.js');
}

export async function removeOdtPreviewAddon(
    settings: OdtPreviewAddonSettings,
    files: Pick<OdtPreviewAddonFiles, 'remove'>
): Promise<OdtPreviewAddonSettings> {
    if (settings.installPath) {
        await files.remove(settings.installPath);
    }

    return {
        enabled: false,
        status: 'not-installed'
    };
}

async function downloadBytes(url: string): Promise<Uint8Array> {
    const response = await requestUrl({ url });
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`Download failed with status ${response.status}.`);
    }
    return new Uint8Array(response.arrayBuffer);
}

async function extractZip(
    archive: Uint8Array,
    installPath: string,
    files: OdtPreviewAddonFiles
): Promise<void> {
    for (const [entryPath, content] of Object.entries(unzipSync(archive))) {
        if (entryPath.endsWith('/')) continue;
        const safePath = safeArchivePath(entryPath);
        if (!safePath) continue;

        await files.writeFile(joinPath(installPath, safePath), content);
    }
}

function safeArchivePath(path: string): string | undefined {
    const parts = path
        .split(/[\\/]/)
        .map(part => basename(part.trim()))
        .filter(part => part.length > 0 && part !== '.' && part !== '..');

    return parts.length > 0 ? parts.join('/') : undefined;
}
