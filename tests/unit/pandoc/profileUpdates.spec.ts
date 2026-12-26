import { describe, expect, it } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import type { ExportProfile, PandocExportProfile, PandocExportSettings } from '../../../src/pandoc/core/export/types';
import { compileProfileDraft, createProfileDraft } from '../../../src/pandoc/core/profileDraft';
import { BUNDLED_CATALOG } from './catalogFixture';

const DEFAULT_PDF = pdfOf(normalizePandocExportSettings());
const OLD_PDF: PandocExportProfile = { ...DEFAULT_PDF, extraArgs: ['--pdf-engine=pdflatex'] };

describe('update of stored presets', () => {
    it('chooses the engine for new users', () => {
        expect(JSON.stringify(DEFAULT_PDF)).not.toContain('pdf-engine');
    });

    it('makes the old built-in preset for PDF files automatic', () => {
        expect(pdfOf(load({ profiles: [OLD_PDF] }))).toEqual(DEFAULT_PDF);
        // The dialogs save it with all of its defaults.
        const saved = compileProfileDraft(createProfileDraft(OLD_PDF), BUNDLED_CATALOG) as PandocExportProfile;
        expect(pdfOf(load({ profiles: [saved] }))).toEqual(DEFAULT_PDF);
    });

    it('keeps presets which the user has changed', () => {
        const changed: ExportProfile[] = [
            { ...OLD_PDF, name: 'My PDF' },
            { ...OLD_PDF, extraArgs: ['--pdf-engine=pdflatex', '--toc'] },
            { ...OLD_PDF, extraArgs: ['--pdf-engine=xelatex'] },
            { ...OLD_PDF, id: 'pdf-2' }
        ];

        for (const profile of changed) expect(load({ profiles: [profile] }).profiles).toEqual([profile]);
    });

    it('keeps an engine which is set later', () => {
        const { presetsVersion } = load({ profiles: [OLD_PDF] });

        expect(pdfOf(load({ profiles: [OLD_PDF], presetsVersion }))).toEqual(OLD_PDF);
    });
});

describe('fonts in the settings', () => {
    it('are kept if they have a usable name', () => {
        const pdfFonts = { 'zh-Hans': 'Noto Serif CJK SC', ja: 'a}\\input{b', klingon: 'Font', ko: 5 };

        expect(load({ pdfFonts } as never).pdfFonts).toEqual({ 'zh-Hans': 'Noto Serif CJK SC' });
        expect(load({ pdfFonts: 'x' } as never).pdfFonts).toEqual({});
        expect(load({}).pdfFonts).toEqual({});
    });
});

function load(settings: Partial<PandocExportSettings>): PandocExportSettings {
    return normalizePandocExportSettings(settings);
}

function pdfOf({ profiles }: PandocExportSettings): PandocExportProfile {
    return profiles.find(({ id }) => id === 'pdf') as PandocExportProfile;
}
