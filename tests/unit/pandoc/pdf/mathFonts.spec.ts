import { describe, expect, it } from '@jest/globals';

import { readNoteCharacters } from '../../../../src/pandoc/core/pdf/noteCharacters';
import { planPdf } from '../../../../src/pandoc/core/pdf/pdfPlan';
import { PdfFontLibrary } from '../../../../src/pandoc/core/pdf/fontLibrary';
import type { PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import type { FontFace } from '../../../../src/pandoc/core/pdf/fontFaces';
import { createRunResult, createSystem } from '../guiFixture';
import { codes, createFace, createLibrary, createSystemWith, CYRILLIC, HAN } from './pdfFixture';

const GREEK = '1d6fc-1d71b 2200-22ff';

describe('characters of formulas', () => {
    it('are those outside of texts and commands', () => {
        const { formulas, needs } = readNoteCharacters('$x_1 ≤ \\alpha \\text{если }$ and $$∮ 速$$');

        expect(formulas).toEqual({ literal: codes('≤∮速'), commands: [0x1d6fc] });
        expect(needs.map(({ script }) => script)).toEqual(['zh-Hans', 'cyrillic']);
    });

    it('are not taken from prices', () => {
        expect(readNoteCharacters('$5 и $6, $5/$6 и').formulas).toBeUndefined();
    });
});

describe('fonts of formulas', () => {
    it('need nothing for usual symbols', async () => {
        const plan = await planNote('$x² + α ≤ ½ ∈ ℝ$', { programs: ['xelatex'] });

        expect(plan?.fonts).toEqual([]);
        expect(plan?.warning).toBeUndefined();
    });

    it('do not show words, which need \\text', async () => {
        const plan = await planNote('$скорость = 5$');

        expect(plan?.warning).toMatchObject({
            explanation: 'Formulas cannot show с, к, о, р, т, ь. Write words in them as \\text{…}.',
            links: undefined
        });
        expect((await planNote('$\\text{скорость} = 5$'))?.warning).toBeUndefined();
    });

    it('show Chinese with LuaLaTeX', async () => {
        await expect(planNote('$速度 = 5$')).resolves.toMatchObject({
            args: ['--pdf-engine=lualatex', '-V', 'CJKmainfont=Noto Serif CJK SC'], warning: undefined
        });
        expect((await planNote('$速度 = 5$', { programs: ['xelatex'] }))?.warning?.explanation)
            .toContain('Formulas cannot show 速, 度.');
    });

    it('can lack symbols', async () => {
        expect((await planNote('$5 ₽$'))?.warning?.explanation).toBe('The font for formulas does not have ₽.');

        const partial = mathFace('Partial Math', '2200-222d', true);
        const plan = await planNote('$\\alpha² + ∮ ≤$', { mathfont: 'Partial Math', faces: [partial] });
        expect(plan?.warning?.explanation).toBe(
            '“Partial Math”, which is set in the properties of this note, does not have ∮, ≤, 𝛼.'
        );
    });

    it('must be made for them', async () => {
        const plan = (isMath: boolean) =>
            planNote('$\\alpha$', { mathfont: 'My Font', faces: [mathFace('My Font', GREEK, isMath)] });

        expect((await plan(true))?.warning).toBeUndefined();
        expect((await plan(false))?.warning).toMatchObject({
            title: 'LaTeX cannot use your font for formulas.',
            explanation: '“My Font”, which is set in the properties of this note, is not made for formulas, ' +
                'so LaTeX uses its own font for them.'
        });
    });

    it('are not judged if they are not known, or not used', async () => {
        expect((await planNote('$\\alpha ∮$', { mathfont: 'Unknown' }))?.warning).toBeUndefined();
        const faces = [mathFace('Text', '', false)];
        expect((await planNote('No formula', { mathfont: 'Text', faces }))?.warning).toBeUndefined();
    });

    it('are read from their file where fontconfig is used', async () => {
        const line = ['Text', '80', '0', '100', 'False', '', 'TrueType', '/fonts/Text.ttf', '20-7e'].join('\t');
        const system = createSystem({ runProcess: async () => createRunResult({ stdout: line }) });
        const listFonts = jest.fn(async () => [mathFace('Text', '', false)]);
        const library = new PdfFontLibrary(system, { listFonts });

        await expect(library.readMathFont('text')).resolves.toMatchObject({ isMath: false });
        // Each plan asks, and Obsidian reads the whole file for the answer.
        await expect(library.readMathFont('Text')).resolves.toMatchObject({ isMath: false });
        expect(listFonts).toHaveBeenCalledTimes(1);
        library.refresh();
        await library.readMathFont('Text');
        expect(listFonts).toHaveBeenCalledTimes(2);
        const withoutFiles = new PdfFontLibrary(system, { listFonts: async () => [] });
        expect((await withoutFiles.readMathFont('Text'))?.isMath).toBeUndefined();
    });
});

describe('fonts of code', () => {
    it('are checked for all characters of the code if the user has set them', async () => {
        const options = { monofont: 'Plain Mono', faces: [createFace('Plain Mono', '', true)], programs: ['xelatex'] };

        expect((await planNote('Text ← `a ← б`', options))?.warning?.explanation)
            .toBe('“Plain Mono”, which is set in the properties of this note, does not have ←, б.');
        expect((await planNote('```js\na ← b\n```', options))?.warning?.explanation).toContain('does not have ←.');
        expect((await planNote('Text ← and `code`', options))?.warning).toBeUndefined();
    });

    it('get what they lack from another font with LuaLaTeX', async () => {
        const faces = [createFace('Plain Mono', '', true), createFace('Full Mono', `${CYRILLIC} 2190-21ff`, true)];
        const plan = await planNote('`a ← б`', { monofont: 'Plain Mono', faces });

        expect(plan?.args).toEqual(['--pdf-engine=lualatex', '-V', 'monofontfallback=Full Mono:']);
        expect(plan?.warning).toBeUndefined();
    });
});

function mathFace(family: string, characters: string, isMath: boolean): FontFace {
    const face = createFace(family, characters);
    return { family, readInfo: async () => ({ ...(await face.readInfo())!, isMath }) };
}

interface NoteOptions {
    faces?: FontFace[];
    programs?: string[];
    mathfont?: string;
    monofont?: string;
}

function planNote(source: string, { faces = [], programs = ['xelatex', 'lualatex'], ...metadata }: NoteOptions = {}) {
    const profile: PandocExportProfile = { id: 'pdf', name: 'PDF', type: 'pandoc', to: 'pdf', extension: '.pdf' };
    const variables = { outputPath: '/out/note.pdf', metadata } as never;

    return planPdf(
        { profile, variables, source, env: { PATH: '/usr/bin' }, remembered: {} },
        {
            system: createSystemWith(...programs),
            library: createLibrary(createFace('Noto Serif CJK SC', HAN), createFace('Noto Serif', CYRILLIC), ...faces)
        }
    );
}
