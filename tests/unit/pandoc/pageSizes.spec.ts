import { describe, expect, it } from '@jest/globals';
import { zipSync } from 'fflate';

import {
    DEFAULT_DOCX_PAGE_SIZE,
    extractPptxPageSize,
    readDocxPageSize
} from '../../../src/pandoc/gui/obsidian/renderers/pageSizes';

describe('preview page metadata', () => {
    it('reads the size and the margins which docx-preview gives a section, in points', () => {
        const size = readDocxPageSize(section('width: 612.00pt; min-height: 792.00pt; padding: 72pt 90pt 36pt 54pt'));

        expect(size.widthPx).toBeCloseTo(816);
        expect(size.heightPx).toBeCloseTo(1056);
        expect(size.marginsPx?.top).toBeCloseTo(96);
        expect(size.marginsPx?.right).toBeCloseTo(120);
        expect(size.marginsPx?.bottom).toBeCloseTo(48);
        expect(size.marginsPx?.left).toBeCloseTo(72);
    });

    it('keeps margins of zero', () => {
        const size = readDocxPageSize(section('width: 612pt; min-height: 792pt; padding: 0pt'));

        expect(size.marginsPx).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    });

    it('takes the page of Pandoc for what a section does not say', () => {
        expect(readDocxPageSize(section(''))).toEqual(DEFAULT_DOCX_PAGE_SIZE);
        expect(readDocxPageSize(section('width: 0pt; min-height: 10em; padding-left: 36pt'))).toEqual({
            ...DEFAULT_DOCX_PAGE_SIZE,
            marginsPx: { top: 96, right: 96, bottom: 96, left: 48 }
        });
    });

    it('extracts PPTX slide size from presentation metadata', () => {
        const size = extractPptxPageSize(zip({
            'ppt/presentation.xml': [
                '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">',
                '<p:sldSz cx="12192000" cy="6858000"/>',
                '</p:presentation>'
            ].join('')
        }));

        expect(size?.widthPx).toBeCloseTo(1280);
        expect(size?.heightPx).toBeCloseTo(720);
    });
});

function section(style: string): HTMLElement {
    const element = document.createElement('section');
    element.setAttribute('style', style);
    return element;
}

function zip(entries: Record<string, string>): Uint8Array {
    return zipSync(Object.fromEntries(
        Object.entries(entries).map(([path, content]) => [path, asciiBytes(content)])
    ));
}

function asciiBytes(text: string): Uint8Array {
    return new Uint8Array(Array.from(text).map(char => char.charCodeAt(0)));
}
