import type { PandocTableAttributes } from '../tables/types';

/** HTML5 and RDFa attributes which Pandoc's writer keeps without a `data-` prefix. */
const KNOWN_HTML_ATTRIBUTES = new Set([
    'abbr', 'about', 'accept', 'accept-charset', 'accesskey', 'action', 'allow',
    'allowfullscreen', 'allowpaymentrequest', 'allowusermedia', 'alt', 'as', 'async',
    'autocapitalize', 'autocomplete', 'autofocus', 'autoplay', 'charset', 'checked', 'cite',
    'class', 'color', 'cols', 'colspan', 'content', 'contenteditable', 'controls', 'coords',
    'crossorigin', 'data', 'datatype', 'datetime', 'decoding', 'default', 'defer', 'dir',
    'dirname', 'disabled', 'download', 'draggable', 'enctype', 'enterkeyhint', 'fetchpriority',
    'for', 'form', 'formaction', 'formenctype', 'formmethod', 'formnovalidate', 'formtarget',
    'headers', 'height', 'hidden', 'high', 'href', 'hreflang', 'http-equiv', 'id', 'imagesizes',
    'imagesrcset', 'inputmode', 'integrity', 'is', 'ismap', 'itemid', 'itemprop', 'itemref',
    'itemscope', 'itemtype', 'kind', 'lang', 'list', 'loading', 'loop', 'low', 'manifest',
    'max', 'maxlength', 'media', 'method', 'min', 'minlength', 'multiple', 'muted', 'name',
    'nomodule', 'nonce', 'novalidate', 'open', 'optimum', 'pattern', 'ping', 'placeholder',
    'playsinline', 'poster', 'prefix', 'preload', 'property', 'readonly', 'referrerpolicy',
    'rel', 'required', 'resource', 'rev', 'reversed', 'role', 'rows', 'rowspan', 'sandbox',
    'scope', 'selected', 'shape', 'size', 'sizes', 'slot', 'span', 'spellcheck', 'src',
    'srcdoc', 'srclang', 'srcset', 'start', 'step', 'style', 'tabindex', 'target', 'title',
    'translate', 'type', 'typemustmatch', 'typeof', 'updateviacache', 'usemap', 'value',
    'vocab', 'width', 'workertype', 'wrap'
]);

/** Event handlers would execute code from a note, so they are never applied. */
const EVENT_HANDLER_ATTRIBUTE = /^on/i;

/** Return the name Pandoc's HTML5 writer uses, or null for an unsafe attribute. */
export function getHtmlAttributeName(name: string): string | null {
    if (EVENT_HANDLER_ATTRIBUTE.test(name)) {
        return null;
    }
    return KNOWN_HTML_ATTRIBUTES.has(name) || name.includes(':') || /^(?:data|aria)-/.test(name)
        ? name
        : `data-${name}`;
}

/** Set attributes as Pandoc's HTML5 writer does, which ignores repeated ones. */
export function applyHtmlAttributes(
    element: HTMLElement,
    { id, classes, keyValues }: PandocTableAttributes
): void {
    if (id) {
        element.id = id;
    }
    const names = Array.from(new Set(classes));
    if (names.length > 0) {
        element.className = names.join(' ');
    }
    const applied = new Set<string>();
    keyValues.forEach(([key, value]) => {
        const name = getHtmlAttributeName(key);
        if (name === null || applied.has(key)) {
            return;
        }
        applied.add(key);
        element.setAttribute(name, value);
    });
}
