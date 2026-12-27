import { strFromU8, unzipSync } from 'fflate';

import { buildArchivePage, resolveArchiveAddress } from './archivePage';
import { createFlowPreview } from './shared/flowPreview';
import type { PreviewRenderRequest } from './types';

/** A section of `sitemap.json`, which Pandoc writes into the archive. */
interface SiteMapNode {
    section?: { path?: unknown };
    subsections?: SiteMapNode[];
}

const SITE_MAP_PATH = 'sitemap.json';
const FIRST_PAGE = 'index.html';

/** Shows the archive of linked pages which Pandoc writes for `chunkedhtml`. */
export async function renderChunkedHtmlPreview({ container, artifact, readBinary }: PreviewRenderRequest): Promise<void> {
    const html = chunkedHtmlToPage(await readBinary(artifact.filePath));
    createFlowPreview(container, artifact.notice).createEl('iframe', {
        cls: 'pem-pandoc-preview-frame pem-pandoc-flow-preview-frame',
        attr: {
            sandbox: '',
            title: 'Pandoc export preview'
        }
    }).srcdoc = html;
}

/** Makes one HTML page of the pages of the archive, in the order of its site map. */
export function chunkedHtmlToPage(data: Uint8Array): string {
    let files: Record<string, Uint8Array>;
    try {
        files = unzipSync(data);
    } catch {
        throw new Error('The file is not an archive of HTML pages.');
    }
    const pages = Object.keys(files).filter(path => path.toLowerCase().endsWith('.html')).sort();
    // The first page, and then those of the site map: the map names each page once for each of its sections.
    const ordered = [FIRST_PAGE, ...readSiteMap(files[SITE_MAP_PATH]), ...pages].filter(path => pages.includes(path));
    if (!ordered.length) throw new Error('The file has no HTML pages.');

    return buildArchivePage({
        files,
        documents: Array.from(new Set(ordered)),
        mediaTypes: new Map(),
        // As for a single HTML file, whose preview loads the styles and images which it links to.
        loadsRemoteFiles: true
    });
}

/** The pages of the site map in reading order. An archive of another writer may have none. */
function readSiteMap(file: Uint8Array | undefined): string[] {
    if (!file) return [];

    const paths: string[] = [];
    const visit = ({ section, subsections }: SiteMapNode) => {
        const target = typeof section?.path === 'string' ? resolveArchiveAddress(SITE_MAP_PATH, section.path) : undefined;
        if (target) paths.push(target.path);
        if (Array.isArray(subsections)) subsections.forEach(visit);
    };
    try {
        visit(JSON.parse(strFromU8(file)) as SiteMapNode);
    } catch {
        // Not JSON, or not a tree: the pages are then shown by name.
    }

    return paths;
}
