import { createDocumentCache } from './documentCache';

const splitLines = createDocumentCache((text: string, _config: null) => text.split('\n'));

/** Get the lines of a document, which all of its sections share. */
export function getDocumentLines(text: string): string[] {
    return splitLines(text, null);
}
