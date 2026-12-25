import { describe, expect, it } from '@jest/globals';

import { inferOutputExtension } from '../../../src/pandoc/core/export/outputExtension';
import { BUNDLED_CATALOG } from './catalogFixture';

describe('inferOutputExtension', () => {
    it.each(BUNDLED_CATALOG.outputFormats)('knows the files of %s', format => {
        expect(inferOutputExtension(format, '.unknown')).not.toBe('.unknown');
    });

    it('ignores the extensions of a format', () => {
        expect(inferOutputExtension('commonmark_x-smart+footnotes', '.html')).toBe('.md');
    });

    it('keeps the extension of the preset for other writers', () => {
        expect(inferOutputExtension('${PEM_FORMAT}', 'txt')).toBe('.txt');
        expect(inferOutputExtension('writer.lua', '.txt')).toBe('.txt');
    });
});
