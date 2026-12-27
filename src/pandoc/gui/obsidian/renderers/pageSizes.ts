import { strFromU8, unzipSync } from 'fflate';

export interface PreviewPageSize {
    widthPx: number;
    heightPx: number;
    marginsPx?: PreviewPageMargins;
}

export interface PreviewPageMargins {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

const CSS_PX_PER_INCH = 96;
const EMU_PER_INCH = 914400;
const CSS_PX_PER_UNIT: Record<string, number> = {
    px: 1,
    pt: CSS_PX_PER_INCH / 72,
    in: CSS_PX_PER_INCH,
    cm: CSS_PX_PER_INCH / 2.54,
    mm: CSS_PX_PER_INCH / 25.4,
    pc: CSS_PX_PER_INCH / 6
};

export const LETTER_PAGE_SIZE: PreviewPageSize = {
    widthPx: 8.5 * CSS_PX_PER_INCH,
    heightPx: 11 * CSS_PX_PER_INCH
};

/** The margins of the pages which Pandoc makes without a reference document. */
const DEFAULT_DOCX_MARGINS: PreviewPageMargins = {
    top: CSS_PX_PER_INCH,
    right: CSS_PX_PER_INCH,
    bottom: CSS_PX_PER_INCH,
    left: CSS_PX_PER_INCH
};

export const DEFAULT_DOCX_PAGE_SIZE: PreviewPageSize = { ...LETTER_PAGE_SIZE, marginsPx: DEFAULT_DOCX_MARGINS };

export const DEFAULT_PPTX_PAGE_SIZE: PreviewPageSize = {
    widthPx: 10 * CSS_PX_PER_INCH,
    heightPx: 7.5 * CSS_PX_PER_INCH
};

/**
 * The page of a section which docx-preview made. It gives each section the size and the margins of its
 * own pages, in points, so they do not have to be read from the file once more.
 */
export function readDocxPageSize({ style }: HTMLElement): PreviewPageSize {
    const margin = (value: string, fallback: number) => parseCssLengthPx(value, true) ?? fallback;

    return {
        widthPx: parseCssLengthPx(style.width) ?? DEFAULT_DOCX_PAGE_SIZE.widthPx,
        heightPx: parseCssLengthPx(style.minHeight) ?? DEFAULT_DOCX_PAGE_SIZE.heightPx,
        marginsPx: {
            top: margin(style.paddingTop, DEFAULT_DOCX_MARGINS.top),
            right: margin(style.paddingRight, DEFAULT_DOCX_MARGINS.right),
            bottom: margin(style.paddingBottom, DEFAULT_DOCX_MARGINS.bottom),
            left: margin(style.paddingLeft, DEFAULT_DOCX_MARGINS.left)
        }
    };
}

export function extractPptxPageSize(data: Uint8Array): PreviewPageSize | undefined {
    const presentationXml = unzipText(data, 'ppt/presentation.xml');
    if (!presentationXml) return undefined;

    const document = parseXml(presentationXml);
    const slideSize = elementsByLocalName(document, 'sldSz')[0];
    if (!slideSize) return undefined;

    const width = parsePositiveNumber(attrByLocalName(slideSize, 'cx'));
    const height = parsePositiveNumber(attrByLocalName(slideSize, 'cy'));
    if (!width || !height) return undefined;

    return {
        widthPx: width / EMU_PER_INCH * CSS_PX_PER_INCH,
        heightPx: height / EMU_PER_INCH * CSS_PX_PER_INCH
    };
}

/** A length of CSS in an absolute unit, as pixels. Nothing for other units and for what is no size. */
function parseCssLengthPx(value: string, allowZero = false): number | undefined {
    const match = /^(\d+(?:\.\d+)?)(px|pt|in|cm|mm|pc)$/.exec(value.trim().toLowerCase());
    if (!match) return undefined;

    const amount = Number.parseFloat(match[1]) * CSS_PX_PER_UNIT[match[2]];
    return amount > 0 || (allowZero && amount === 0) ? amount : undefined;
}

function parsePositiveNumber(value?: string): number | undefined {
    const number = Number.parseFloat(value ?? '');
    return Number.isFinite(number) && number > 0 ? number : undefined;
}

function unzipText(data: Uint8Array, path: string): string | undefined {
    try {
        const entries = unzipSync(data);
        const content = entries[path];
        return content ? strFromU8(content) : undefined;
    } catch {
        return undefined;
    }
}

function parseXml(xml: string): Document {
    return new DOMParser().parseFromString(xml, 'application/xml');
}

function elementsByLocalName(root: Document | Element, localName: string): Element[] {
    return Array.from(root.getElementsByTagName('*'))
        .filter((element): element is Element => hasLocalName(element, localName));
}

function attrByLocalName(element: Element, localName: string): string | undefined {
    return Array.from(element.attributes)
        .find(attribute => hasLocalName(attribute, localName))
        ?.value;
}

function hasLocalName(node: Element | Attr, localName: string): boolean {
    return node.localName === localName ||
        node.nodeName === localName ||
        node.nodeName.endsWith(`:${localName}`);
}
