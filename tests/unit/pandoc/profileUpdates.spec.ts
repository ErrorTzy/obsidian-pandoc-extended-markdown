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

        for (const profile of changed) expect(load({ profiles: [profile] }).profiles[0]).toEqual(profile);
    });

    it('takes the download of MathJax out of all presets, but no other address', () => {
        const old = '--mathjax=https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg-full.js';
        const create = (id: string, extraArgs: string[]) => ({ ...DEFAULT_PDF, id, to: 'html', extraArgs });
        const profiles = [create('html', ['--toc', old]), create('mine', [old]), create('other', ['--mathjax=/mathjax.js'])];

        expect(load({ profiles, presetsVersion: 3 }).profiles.map(profile => (profile as PandocExportProfile).extraArgs))
            .toEqual([['--toc'], [], ['--mathjax=/mathjax.js']]);
        expect(load({ profiles, presetsVersion: 4 }).profiles).toEqual(profiles);
        expect(JSON.stringify(normalizePandocExportSettings())).not.toMatch(/https?:/);
    });

    it('adds the presets for slides once', () => {
        const old = load({ profiles: [DEFAULT_PDF], presetsVersion: 2 });
        expect(old.profiles.map(({ id }) => id)).toEqual(['pdf', 'pdf-slides', 'web-slides']);

        const profiles = old.profiles.filter(({ id }) => id !== 'pdf-slides');
        expect(load({ ...old, profiles }).profiles.map(({ id }) => id)).toEqual(['pdf', 'web-slides']);
    });

    it('neither replaces a preset of the user nor uses its name again', () => {
        const own: ExportProfile[] = [
            { ...DEFAULT_PDF, name: 'pdf Slides' },
            { ...DEFAULT_PDF, id: 'web-slides', name: 'Mine' }
        ];

        expect(load({ profiles: own, presetsVersion: 2 }).profiles.map(({ id, name }) => [id, name])).toEqual([
            ['pdf', 'pdf Slides'],
            ['web-slides', 'Mine'],
            ['pdf-slides', 'PDF slides 2']
        ]);
    });

    it('keeps an engine which is set later', () => {
        const { presetsVersion } = load({ profiles: [OLD_PDF] });

        expect(pdfOf(load({ profiles: [OLD_PDF], presetsVersion }))).toEqual(OLD_PDF);
    });
});

describe('what happens after an export', () => {
    it.each([
        [{}, 'open'],
        [{ openOutputFile: true, revealOutputFile: false }, 'open'],
        [{ openOutputFile: true, revealOutputFile: true }, 'open'],
        [{ openOutputFile: false, revealOutputFile: true }, 'folder'],
        [{ openOutputFile: false, revealOutputFile: false }, 'message'],
        [{ openOutputFile: true, afterExport: 'folder' }, 'folder'],
        [{ afterExport: 'message' }, 'message'],
        [{ afterExport: 'explode' }, 'open']
    ])('is made of the old switches %j', (stored, expected) => {
        const settings = load(stored as never);

        expect(settings.afterExport).toBe(expected);
        expect(settings).not.toHaveProperty('openOutputFile');
    });

    it('keeps what a preset has decided', () => {
        const loadPreset = (switches: object) => load({
            openOutputFile: true,
            profiles: [{ ...DEFAULT_PDF, ...switches }]
        } as never).profiles[0];

        expect(loadPreset({ openOutputFile: false }).afterExport).toBe('message');
        expect(loadPreset({ openOutputFile: false, revealOutputFile: true }).afterExport).toBe('folder');
        expect(loadPreset({ revealOutputFile: false }).afterExport).toBe('open');
        expect(loadPreset({})).toEqual(DEFAULT_PDF);
        expect(loadPreset({ openOutputFile: false })).not.toHaveProperty('openOutputFile');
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
