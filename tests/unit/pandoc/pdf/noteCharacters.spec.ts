import { describe, expect, it } from '@jest/globals';

import { readNoteCharacters } from '../../../../src/pandoc/core/pdf/noteCharacters';
import { codes } from './pdfFixture';

describe('characters of a note', () => {
    it('are basic if pdfLaTeX has them', () => {
        expect(readNoteCharacters('Café – “naïve” €5 $x^2$\n\n`code`\n')).toMatchObject({ isBasic: true, needs: [] });
        expect(readNoteCharacters('中')).toMatchObject({ isBasic: false });
    });

    it.each([
        ['这个问题很简单', '', 'zh-Hans'],
        ['這個問題很簡單', '', 'zh-Hant'],
        ['日本語のテスト', '', 'ja'],
        ['한국어 문서', '', 'ko'],
        ['直骨', 'zh-TW', 'zh-Hant'],
        ['直骨', 'zh-CN', 'zh-Hans'],
        ['直骨', 'ja', 'ja'],
        ['直骨', 'ko-KR', 'ko'],
        ['直骨', 'en', 'zh-Hans']
    ])('need the font for the right variant: %s %s', (text, language, script) => {
        expect(readNoteCharacters(text, language).needs).toEqual([
            expect.objectContaining({ script, characters: [...new Set(codes(text.replace(' ', '')))].sort((a, b) => a - b) })
        ]);
    });

    it('are grouped by script, apart from code', () => {
        const { needs } = readNoteCharacters('Привет γ ไทย ✓ 😀\n\n```\n├── код\n```\n');

        expect(needs.map(({ script }) => script).sort())
            .toEqual(['code', 'cyrillic', 'emoji', 'greek', 'symbols', 'thai']);
        expect(needs.find(({ script }) => script === 'code')?.characters).toEqual(codes('─├дко').sort((a, b) => a - b));
    });

    it('do not include those of formulas, which have a font of their own', () => {
        expect(readNoteCharacters('$α ≤ β$ and $$∑ω$$').needs).toEqual([]);
        expect(readNoteCharacters('$x_{中}$').needs).toEqual([expect.objectContaining({ characters: codes('中') })]);
    });

    it('come with a sample, and with the other characters which their font needs', () => {
        const { needs, baseCharacters } = readNoteCharacters('ab я Привет, мир');

        expect(needs[0].sample).toBe('Привет');
        expect(baseCharacters).toEqual(codes('ab,'));
    });

    it('tell a note which is written from right to left', () => {
        expect(readNoteCharacters('שלום עולם').rightToLeftLanguage).toBe('he');
        expect(readNoteCharacters('مرحبا بالعالم').rightToLeftLanguage).toBe('ar');
        expect(readNoteCharacters('A long text with שלום').rightToLeftLanguage).toBeUndefined();
    });
});
