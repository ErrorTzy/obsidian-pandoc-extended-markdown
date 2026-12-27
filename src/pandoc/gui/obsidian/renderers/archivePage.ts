import { strFromU8 } from 'fflate';

/** An archive whose documents are shown as one page. */
export interface PageArchive {
    /** The files of the archive by their path. */
    files: Record<string, Uint8Array>;
    /** The paths of the documents in the order in which a reader shows them. */
    documents: string[];
    /** What the archive says about the kind of a file. */
    mediaTypes: Map<string, string>;
    /** Whether the page may load what the documents link to on the internet. */
    loadsRemoteFiles: boolean;
}

/** An archive, and the files which the page has as `data:` addresses already. */
interface Book extends PageArchive {
    dataUrls: Map<string, string>;
    /** The text of the style sheets, with what they import and show inside. */
    styleSheets: Map<string, string>;
    /** An empty `style` element of the page, for the style sheets which the documents link to. */
    sheetTemplate: Element;
}

/** A file of the archive which an address in another file means. */
interface ArchiveTarget {
    path: string;
    /** With its `#`, or empty. */
    fragment: string;
}

/** Stands for the folder of the archive, so that `URL` resolves relative addresses. */
const ARCHIVE_ROOT = 'http://archive.invalid/';
/** What a frame calls a page which it has as text (`srcdoc`). */
const FRAME_ADDRESS = 'about:srcdoc';
const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** For a page which has all it shows inside: no network, and neither frames nor plugins. */
const CONTENT_SECURITY_POLICY =
    "default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline'";
/** The kinds of the files which pages show, for archives which do not say them. */
const MEDIA_TYPES: Record<string, string> = {
    css: 'text/css',
    gif: 'image/gif',
    jpeg: 'image/jpeg',
    jpg: 'image/jpeg',
    png: 'image/png',
    svg: 'image/svg+xml',
    webp: 'image/webp'
};
/**
 * The style sheets of the archive are in the text of the page: Obsidian allows a frame no style sheets from
 * `data:` addresses. So the page has a `style` element to copy. For the app itself, the plugin creates none.
 */
const EMPTY_PAGE = '<!DOCTYPE html><html><head><style></style></head><body></body></html>';
/** The address of a file in `url()`, with and without quotation marks. */
const CSS_ADDRESS = '(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'();]+))';
const CSS_URL = new RegExp(`url\\(\\s*${CSS_ADDRESS}\\s*\\)`, 'gi');
/** `@import "a.css" print;` and `@import url(a.css);`, with the media in the last group. */
const CSS_IMPORT = new RegExp(`@import\\s+(?:url\\(\\s*${CSS_ADDRESS}\\s*\\)|${CSS_ADDRESS})([^;]*);`, 'gi');
/** `String.fromCharCode` takes this many bytes at once on every engine. */
const BASE64_CHUNK = 0x8000;

/**
 * Makes one HTML page of the documents of an archive: one below the other, with the style sheets, fonts
 * and images of the archive inside, and with links between the documents. The page is for a frame without scripts.
 */
export function buildArchivePage(archive: PageArchive): string {
    const page = new DOMParser().parseFromString(EMPTY_PAGE, 'text/html');
    const sheetTemplate = page.head.removeChild(page.head.firstElementChild as Element);
    const book: Book = { ...archive, dataUrls: new Map(), styleSheets: new Map(), sheetTemplate };
    const documents = book.documents.map(path => parseDocument(strFromU8(book.files[path])));
    const anchors = new Map(book.documents.map((path, index) => [
        path,
        documents[index].body?.getAttribute('id') || `pem-document-${index + 1}`
    ]));
    if (!book.loadsRemoteFiles) {
        const policy = page.head.appendChild(page.createElement('meta'));
        policy.httpEquiv = 'Content-Security-Policy';
        policy.content = CONTENT_SECURITY_POLICY;
    }
    const base = page.head.appendChild(page.createElement('base'));
    // The address of the page of a frame is that of the app, where `#chapter` would lead without this.
    base.href = FRAME_ADDRESS;
    // A link opens a window, which the frame does not allow, unless `relinkAnchors` says that it stays in the page.
    base.target = '_blank';

    const headElements = new Set<string>();
    documents.forEach((source, index) => {
        const path = book.documents[index];
        source.querySelectorAll('script, base, meta').forEach(element => element.remove());
        inlineStyleSheets(source, path, book);
        inlineMedia(source, path, book);
        relinkAnchors(source, path, anchors);
        moveStyleSheets(source, page, headElements);
        appendDocument(source, page, anchors.get(path) ?? '');
    });
    // `</style>` in a style sheet, as in a text which it adds, would end the element in the text of the page.
    page.querySelectorAll('style').forEach(style => {
        style.textContent = (style.textContent ?? '').replace(/<\//g, '<\\/');
    });

    return `<!DOCTYPE html>\n${page.documentElement.outerHTML}`;
}

/** Finds the file which `address` means in the file at `basePath`, if it is an address within the archive. */
export function resolveArchiveAddress(basePath: string, address: string): ArchiveTarget | undefined {
    try {
        const url = new URL(address, ARCHIVE_ROOT + basePath.split('/').map(encodeURIComponent).join('/'));
        if (!url.href.startsWith(ARCHIVE_ROOT)) return undefined;
        return { path: decodeURIComponent(url.pathname.slice(1)), fragment: url.hash };
    } catch {
        // Not an address, or with a `%` which encodes nothing.
        return undefined;
    }
}

/** Makes a `data:` address of the file which `address` means, if the archive has it. */
function toDataUrl(book: Book, basePath: string, address: string): string | undefined {
    const target = resolveArchiveAddress(basePath, address);
    const file = target && book.files[target.path];
    if (!target || !file) return undefined;

    let dataUrl = book.dataUrls.get(target.path);
    if (dataUrl === undefined) {
        const extension = target.path.slice(target.path.lastIndexOf('.') + 1).toLowerCase();
        const mediaType = book.mediaTypes.get(target.path) || MEDIA_TYPES[extension] || 'application/octet-stream';
        dataUrl = `data:${mediaType};base64,${toBase64(file)}`;
        book.dataUrls.set(target.path, dataUrl);
    }

    return dataUrl + target.fragment;
}

function toBase64(bytes: Uint8Array): string {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
    }

    return window.btoa(binary);
}

/** Puts the files which the styles show into their text, and linked style sheets of the archive into `style` elements. */
function inlineStyleSheets(source: Document, path: string, book: Book): void {
    source.querySelectorAll('style').forEach(style => {
        style.textContent = inlineCssFiles(style.textContent ?? '', path, book);
    });
    source.querySelectorAll('[style]').forEach(element => {
        element.setAttribute('style', inlineCssFiles(element.getAttribute('style') ?? '', path, book));
    });
    source.querySelectorAll('link').forEach(link => {
        const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
        const target = resolveArchiveAddress(path, link.getAttribute('href') ?? '');
        if (rel.includes('stylesheet') && !rel.includes('alternate') && target && book.files[target.path]) {
            const style = source.importNode(book.sheetTemplate, false);
            const media = link.getAttribute('media');
            if (media) style.setAttribute('media', media);
            if (!book.styleSheets.has(target.path)) book.styleSheets.set(target.path, readStyleSheet(book, target.path, []));
            style.textContent = book.styleSheets.get(target.path) ?? '';
            link.replaceWith(style);
        } else if (!book.loadsRemoteFiles || target) {
            // The frame could not find it: relative addresses mean files of the archive.
            link.remove();
        }
    });
}

/** The text of a style sheet of the archive, with the style sheets which it imports and the files which it shows. */
function readStyleSheet(book: Book, path: string, importers: string[]): string {
    const css = strFromU8(book.files[path]).replace(CSS_IMPORT, (rule: string, ...groups: Array<string | undefined>) => {
        const address = groups.slice(0, 6).find(group => group !== undefined) ?? '';
        const media = (groups[6] ?? '').trim();
        const target = resolveArchiveAddress(path, address);
        if (!target || !book.files[target.path]) return rule;
        if (target.path === path || importers.includes(target.path)) return '';

        const imported = readStyleSheet(book, target.path, [...importers, path]);
        return media ? `@media ${media} {\n${imported}\n}` : imported;
    });

    return inlineCssFiles(css, path, book);
}

/** Replaces the addresses of files of the archive in `url()` with their content. */
function inlineCssFiles(css: string, basePath: string, book: Book): string {
    return css.replace(CSS_URL, (rule: string, ...groups: Array<string | undefined>) => {
        const address = groups.slice(0, 3).find(group => group !== undefined) ?? '';
        const dataUrl = address.startsWith('data:') ? undefined : toDataUrl(book, basePath, address);
        return dataUrl ? `url("${dataUrl}")` : rule;
    });
}

/** Puts the images, sounds and films of the archive into the elements which show them. */
function inlineMedia(source: Document, path: string, book: Book): void {
    source.querySelectorAll('*').forEach(element => {
        // Its addresses are relative to the archive too, and `src` names the same image.
        element.removeAttribute('srcset');
        Array.from(element.attributes).filter(attribute => loadsFile(element, attribute)).forEach(attribute => {
            const dataUrl = toDataUrl(book, path, attribute.value);
            if (dataUrl) attribute.value = dataUrl;
        });
    });
}

/** Whether the browser loads what the attribute names as soon as it shows the element. */
function loadsFile(element: Element, { localName }: Attr): boolean {
    if (localName === 'src' || localName === 'poster') return true;
    // `image` and `use` of SVG, with `href` or `xlink:href`.
    return localName === 'href' && element.namespaceURI === SVG_NAMESPACE && element.localName !== 'a';
}

/** Lets links to documents of the archive go to their place in the page. `anchors` has the ID of each document. */
function relinkAnchors(source: Document, path: string, anchors: Map<string, string>): void {
    source.querySelectorAll('a[href], area[href]').forEach(link => {
        const address = link.getAttribute('href') ?? '';
        const target = address.startsWith('#') ? undefined : resolveArchiveAddress(path, address);
        const anchor = target && anchors.get(target.path);
        if (target && anchor) link.setAttribute('href', target.fragment || `#${anchor}`);
        if (anchor || address.startsWith('#')) link.setAttribute('target', '_self');
    });
}

/** Moves the style sheets in the head of a document to the head of the page, unless another document had the same. */
function moveStyleSheets(source: Document, page: Document, headElements: Set<string>): void {
    source.querySelectorAll('head style, head link').forEach(element => {
        const key = `${element.getAttribute('media') ?? ''}\n${element.getAttribute('href') ?? element.textContent}`;
        if (key.trim() && !headElements.has(key)) page.head.append(page.importNode(element, true));
        headElements.add(key);
    });
}

/** Adds the body of a document to the page, in an element which a link can go to. */
function appendDocument(source: Document, page: Document, anchor: string): void {
    const wrapper = page.body.appendChild(page.createElement('div'));
    // What a style sheet can select of the elements which each document has, and the page only once.
    ['lang', 'dir'].forEach(name => copyAttribute(source.documentElement, wrapper, name));
    Array.from(source.body?.attributes ?? []).forEach(({ name }) => copyAttribute(source.body, wrapper, name));
    wrapper.id = anchor;
    wrapper.append(...Array.from(source.body?.childNodes ?? [], node => page.importNode(node, true)));
}

function copyAttribute(from: Element, to: Element, name: string): void {
    const value = from.getAttribute(name);
    if (value !== null) to.setAttribute(name, value);
}

/** Reads a document as XHTML, or as HTML if it is not well-formed. A reader would show an error then. */
function parseDocument(text: string): Document {
    const parser = new DOMParser();
    const xhtml = parser.parseFromString(text, 'application/xhtml+xml');
    const isXhtml = xhtml.documentElement.namespaceURI === XHTML_NAMESPACE &&
        xhtml.documentElement.localName === 'html' &&
        !xhtml.querySelector('parsererror');

    return isXhtml ? xhtml : parser.parseFromString(text, 'text/html');
}
