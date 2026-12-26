import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const STYLES_FILE = 'word/styles.xml';
const TABLE_STYLE = /<w:style\b[^>]*w:styleId="Table"[^>]*>[\s\S]*?<\/w:style>/;
const OUTER_LINES = '<w:tblBorders>' +
    '<w:top w:val="single" w:sz="8" w:space="0" w:color="auto"/>' +
    '<w:bottom w:val="single" w:sz="8" w:space="0" w:color="auto"/>' +
    '</w:tblBorders>';
const HEADER_LINE = '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>';

/**
 * The Word file with the look of documents of Pandoc, but with lines around tables and below their
 * headings as in a PDF. Returns nothing if this version of Pandoc has another file.
 */
export function addTableLines(template: Uint8Array): Uint8Array | undefined {
    const files = unzipSync(template);
    const styles = files[STYLES_FILE] && strFromU8(files[STYLES_FILE]);
    const style = styles && TABLE_STYLE.exec(styles)?.[0];
    if (!style || style.includes('<w:tblBorders>')) return undefined;

    const changed = style
        .replace(/(<w:tblPr>\s*(?:<w:tblInd\b[^>]*\/>)?)/, `$1${OUTER_LINES}`)
        .replace(/<w:bottom w:val="single"\s*\/>/, HEADER_LINE);
    if (!changed.includes(OUTER_LINES)) return undefined;
    return zipSync({ ...files, [STYLES_FILE]: strToU8(styles.replace(style, () => changed)) });
}
