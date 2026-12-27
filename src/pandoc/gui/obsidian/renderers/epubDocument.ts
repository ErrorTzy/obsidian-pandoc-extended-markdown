import { strFromU8, unzipSync } from 'fflate';

import { buildArchivePage, resolveArchiveAddress } from './archivePage';
import type { PageArchive } from './archivePage';

const CONTAINER_PATH = 'META-INF/container.xml';

/**
 * Makes one HTML page of an EPUB file, with its documents one below the other.
 * An EPUB file has all it shows inside, so the page loads nothing from elsewhere.
 */
export function epubToHtml(data: Uint8Array): string {
    return buildArchivePage(openEpub(data));
}

function openEpub(data: Uint8Array): PageArchive {
    let files: PageArchive['files'];
    try {
        files = unzipSync(data);
    } catch {
        throw new Error('The file is not an EPUB file.');
    }
    const container = files[CONTAINER_PATH];
    const packagePath = container && parseXml(container).querySelector('rootfile')?.getAttribute('full-path');
    const packageFile = packagePath ? files[packagePath] : undefined;
    if (!packagePath || !packageFile) throw new Error('The EPUB file does not name its package.');

    const paths = new Map<string, string>();
    const mediaTypes = new Map<string, string>();
    const opf = parseXml(packageFile);
    opf.querySelectorAll('manifest > item').forEach(item => {
        const target = resolveArchiveAddress(packagePath, item.getAttribute('href') ?? '');
        if (!target) return;
        paths.set(item.getAttribute('id') ?? '', target.path);
        mediaTypes.set(target.path, item.getAttribute('media-type') ?? '');
    });
    // The spine has the documents in the order in which a reader shows them.
    const documents = Array.from(opf.querySelectorAll('spine > itemref'), ref => paths.get(ref.getAttribute('idref') ?? ''))
        .filter((path): path is string => path !== undefined && path in files);
    if (!documents.length) throw new Error('The EPUB file has no documents.');

    return { files, documents, mediaTypes, loadsRemoteFiles: false };
}

function parseXml(file: Uint8Array): Document {
    return new DOMParser().parseFromString(strFromU8(file), 'application/xml');
}
