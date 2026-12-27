import { describe, expect, it } from '@jest/globals';

import { listOptionEntries } from '../../../../src/pandoc/core/options/optionEntries';
import { findPlannedValue } from '../../../../src/pandoc/core/options/plannedValues';
import type { PdfPlan } from '../../../../src/pandoc/core/pdf/pdfPlan';
import { BUNDLED_CATALOG } from '../catalogFixture';

const ENTRIES = listOptionEntries(BUNDLED_CATALOG);

describe('what the export uses for an option which the preset does not set', () => {
    it.each([
        [['-V', 'mainfont=Noto Serif']],
        [['--variable', 'mainfont=Noto Serif']],
        [['--variable=mainfont=Noto Serif']],
        [['--pdf-engine', 'xelatex', '-V', 'mainfont:Noto Serif']]
    ])('is found for a variable, however the plan writes it: %j', args => {
        const font = ENTRIES.find(({ id }) => id === '--variable mainfont')!;
        const size = ENTRIES.find(({ id }) => id === '--variable fontsize')!;

        expect(findPlannedValue(font, { pdf: { args } as PdfPlan })).toBe('Noto Serif');
        expect(findPlannedValue(size, { pdf: { args } as PdfPlan })).toBeUndefined();
    });
});
