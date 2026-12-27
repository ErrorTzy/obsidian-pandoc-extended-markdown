import { describe, expect, it } from '@jest/globals';

import { isChineseNote, readNoteCharacters } from '../../../../src/pandoc/core/pdf/noteCharacters';
import { codes } from './pdfFixture';

describe('characters of a note', () => {
    it('are basic if pdfLaTeX has them', () => {
        expect(readNoteCharacters('Café – “naïve” €5 $x^2$\n\n`code`\n')).toMatchObject({ isBasic: true, needs: [] });
        expect(readNoteCharacters('中')).toMatchObject({ isBasic: false });
    });

    it.each([
        ['Foo™, Ĳssel and a\u200bb\u202f!', true],
        ['Text `é €` and\n\n```\nnaïve – ﬁ\n```\n', true],
        // Latin Modern Mono of pdfLaTeX lacks these.
        ['Text `Foo™`', false],
        ['```\nĲssel\n```\n', false],
        // Pandoc only replaces these in the text.
        ['Text\n\n```\nfoo\u200bbar\n```\n', false],
        ['~~~js\nfoo\u202fbar\n~~~\n', false],
        ['$x \\text{ où } y$', true],
        ['$x \\text{a\u200bb}$', false],
        // In formulas, pdfLaTeX stops at letters with accents, and sets other characters wrongly.
        ['$x_{mīn}$', false],
        ['$$a × b$$', false],
        ['$a\u200bb$', false]
    ])('are basic where pdfLaTeX can set them: %j', (text, isBasic) => {
        expect(readNoteCharacters(text).isBasic).toBe(isBasic);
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

    it('need a font for code which only Latin Modern Roman has', () => {
        expect(readNoteCharacters('Text ﬁ and ﬂ').needs).toEqual([]);
        expect(readNoteCharacters('Text ﬁ and `ﬁ ﬂ`').needs)
            .toEqual([expect.objectContaining({ script: 'code', characters: codes('ﬁﬂ') })]);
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

    it('have a sample for each script, also if scripts share a character', () => {
        const { needs } = readNoteCharacters('😀 a я. Привет, мир and 中 with 中文字 `я код`');
        const samples = Object.fromEntries(needs.map(({ script, sample }) => [script, sample]));

        expect(samples).toEqual({ 'zh-Hans': '中文字', emoji: '😀 a я', cyrillic: 'Привет', code: 'код' });
    });

    it('are not read again for the same text', () => {
        const text = 'Привет 中文';

        expect(readNoteCharacters(text, 'ja')).toBe(readNoteCharacters(`${text}`, 'ja'));
        expect(readNoteCharacters(text, 'zh').needs[0].script).toBe('zh-Hans');
        expect(readNoteCharacters(`${text}!`, 'zh')).not.toBe(readNoteCharacters(text, 'zh'));
    });

    it.each(['`', '~'])('are read in a time which grows with the note, also for a long line of %s', mark => {
        const start = Date.now();
        const { needs } = readNoteCharacters(`я\n\n${mark.repeat(100_000)}`);

        // With a pattern which tries each length of the fence, this took seconds.
        expect(Date.now() - start).toBeLessThan(1000);
        expect(needs.map(({ script }) => script)).toEqual(['cyrillic']);
    });

    it('take a block of code up to a fence which is as long as its first one', () => {
        const { needs } = readNoteCharacters('````\nя\n```\nд\n````\n\nж');

        expect(needs.map(({ script, characters }) => [script, characters])).toEqual([
            ['cyrillic', codes('ж')], ['code', codes('дя').sort((a, b) => a - b)]
        ]);
    });

    it('are the same for a note with the line ends of Windows', () => {
        const note = '---\ntitle: Kṛṣṇa\nlang: en\n---\n\nПривет `код`\n\n```\nя\n```\n';
        const windows = note.replace(/\n/g, '\r\n');

        expect(readNoteCharacters(`\ufeff${windows}`)).toEqual(readNoteCharacters(note));
        expect(readNoteCharacters(windows).bodyCharacters).toEqual([]);
    });

    it('tell a note which is written from right to left', () => {
        expect(readNoteCharacters('שלום עולם').rightToLeftLanguage).toBe('he');
        expect(readNoteCharacters('مرحبا بالعالم').rightToLeftLanguage).toBe('ar');
        expect(readNoteCharacters('A long text with שלום').rightToLeftLanguage).toBeUndefined();
    });
});

describe('notes in Chinese', () => {
    it.each([
        ['这是一个证明。', '', true],
        ['# 一致有界性\n\n由 Banach 和 Steinhaus 证明的一致有界性原理 `const x = 1`，$\\text{for all } x$。', '', true],
        ['---\ntitle: A Long Title in English\nbibliography: library.bib\n---\n\n正如 [@rudin1976, p. 89] 所述', '', true],
        ['---\r\ntitle: A Long Title in English\r\nbibliography: library.bib\r\n---\r\n\r\n正如 [@rudin1976, p. 89] 所述', '', true],
        ['Text', 'zh-CN', true],
        ['這個證明', '', true],
        ['The word 证明 means proof in Chinese.', '', false],
        ['これは証明です。', '', false],
        ['증명', '', false],
        ['这是一个证明。', 'en', false],
        ['', '', false]
    ])('%j with the language %j: %s', (text, language, expected) => {
        expect(isChineseNote(text, language)).toBe(expected);
    });
});
