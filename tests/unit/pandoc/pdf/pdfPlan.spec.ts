import { describe, expect, it, jest } from '@jest/globals';

import { buildExportVariables } from '../../../../src/pandoc/core/export/variables';
import { setPdfEngine } from '../../../../src/pandoc/core/pdf/pdfOptions';
import { planPdf } from '../../../../src/pandoc/core/pdf/pdfPlan';
import type { ExportVariables, PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import type { FontFace } from '../../../../src/pandoc/core/pdf/fontFaces';
import type { RememberedFonts } from '../../../../src/pandoc/core/pdf/pdfFonts';
import { createSystem } from '../guiFixture';
import { createFace, createLibrary, createSystemWith, CYRILLIC, HAN } from './pdfFixture';

const PDF: PandocExportProfile = { id: 'pdf', name: 'PDF', type: 'pandoc', to: 'pdf', extension: '.pdf' };
const LATEX = ['pdflatex', 'xelatex', 'lualatex'];
const LATIN_FACE = createFace('Latin Only', '');
const FACES = [
    createFace('Noto Serif CJK SC', HAN), createFace('Other Han', HAN), createFace('DejaVu Serif', `${CYRILLIC} 2713`),
    createFace('DejaVu Sans Mono', CYRILLIC, true), createFace('Noto Serif Thai', 'e00-e7f'),
    createFace('Noto Serif Hebrew', '590-5ff'), createFace('Noto Color Emoji', '1f600-1f64f')
];

describe('plan for a PDF', () => {
    it('is only made for PDF files', async () => {
        await expect(plan('中', { profile: { ...PDF, to: 'docx', extension: '.docx' } })).resolves.toBeUndefined();
        await expect(plan('中', { profile: { ...PDF, to: 'typst' } })).resolves.toBeUndefined();
        await expect(plan('中', { profile: { ...PDF, to: 'latex' } })).resolves.toBeDefined();
        await expect(plan('中', { profile: { ...PDF, extraArgs: ['-d', 'pdf.yaml'] } })).resolves.toBeUndefined();
    });

    it('takes the first engine which has the characters', async () => {
        await expect(plan('Text')).resolves.toMatchObject({ args: ['--pdf-engine=pdflatex'], fonts: [] });
        await expect(plan('Text', { programs: ['lualatex'] })).resolves.toMatchObject({ args: ['--pdf-engine=lualatex'] });
        await expect(plan('中文')).resolves.toMatchObject({
            args: ['--pdf-engine=xelatex', '-V', 'CJKmainfont=Noto Serif CJK SC']
        });
        await expect(plan('中文', { programs: ['pdflatex', 'lualatex'] })).resolves.toMatchObject({
            args: ['--pdf-engine=lualatex', '-V', 'CJKmainfont=Noto Serif CJK SC']
        });
    });

    it('leaves code and formulas which pdfLaTeX cannot set to the next engine', async () => {
        for (const text of ['Text `Foo™`', 'Text\n\n```\nfoo\u200bbar\n```\n', '$x_{mīn}$']) {
            expect((await plan(text))?.args[0]).toBe('--pdf-engine=xelatex');
        }
        await expect(plan('Foo™ and `é` and $x^2$')).resolves.toMatchObject({ args: ['--pdf-engine=pdflatex'] });
    });

    it('also reads the properties and the options of the preset', async () => {
        const profile = { ...PDF, metadata: { title: '标题' } };

        expect((await plan('Text', { profile }))?.args).toContain('CJKmainfont=Noto Serif CJK SC');
        expect((await plan('Text', { profile: { ...PDF, extraArgs: ['-M', 'title=标题'] } }))?.args)
            .toContain('CJKmainfont=Noto Serif CJK SC');
    });

    it('uses the font which the user has chosen', async () => {
        await expect(plan('中文', { remembered: { 'zh-Hans': 'Other Han' } })).resolves.toMatchObject({
            args: expect.arrayContaining(['CJKmainfont=Other Han']),
            fonts: [{ script: 'zh-Hans', family: 'Other Han', sample: '中文' }]
        });
    });

    it('has fonts for several scripts', async () => {
        expect((await plan('中文 Привет `код` ✓'))?.args).toEqual([
            '--pdf-engine=xelatex', '-V', 'CJKmainfont=Noto Serif CJK SC', '-V', 'mainfont=DejaVu Serif',
            '-V', 'monofont=DejaVu Sans Mono'
        ]);
    });

    it('uses LuaLaTeX for emoji and for scripts whose letters change their shape', async () => {
        expect((await plan('ไทย 😀'))?.args).toEqual([
            '--pdf-engine=lualatex', '-V', 'mainfont=Latin Modern Roman',
            '-V', 'mainfontfallback=Noto Color Emoji:mode=harf',
            '-V', 'mainfontfallback=Noto Serif Thai:mode=harf;script=thai',
            '-V', 'monofont=Latin Modern Mono', '-V', 'monofontfallback=Noto Color Emoji:mode=harf'
        ]);
        expect((await plan('שלום עולם'))?.args).toEqual(expect.arrayContaining(['dir=rtl', 'lang=he']));
    });

    it('asks for LaTeX if it is missing or not enough', async () => {
        const without = await plan('Text', { programs: ['apt'] });
        expect(without?.problem).toMatchObject({
            id: 'latex-missing',
            installCommand: 'sudo apt install texlive-xetex texlive-luatex lmodern',
            actions: ['get-latex', 'check-again']
        });

        expect((await plan('中文', { programs: ['pdflatex'] }))?.problem?.explanation).toContain('lacks XeLaTeX');
        expect((await plan('ไทย', { programs: ['xelatex'] }))?.problem?.explanation).toContain('LuaLaTeX, which Thai');
    });

    it('asks for a font if none has the characters', async () => {
        const chinese = await plan('中文', { faces: [] });
        expect(chinese?.problem).toMatchObject({ id: 'font-missing', title: 'A font for Chinese is missing.' });
        // Each link is a file to install, for the script of the note.
        expect(chinese?.problem?.links?.map(({ text, url }) => [text, url.split('/').pop()])).toEqual([
            ['Noto Serif SC, for long texts (69 MB)', '14_NotoSerifSC.zip'],
            ['Noto Sans SC, clear and modern (50 MB)', '18_NotoSansSC.zip'],
            ['LXGW WenKai, like handwriting (26 MB)', 'LXGWWenKai-Regular.ttf']
        ]);

        expect((await plan('中文 Привет', { faces: [FACES[0]] }))?.problem?.title).toContain('Cyrillic');
    });

    it('goes on without symbols and emoji which no font has', async () => {
        const symbols = await plan('Text ✓', { faces: [] });

        expect(symbols?.problem).toBeUndefined();
        expect(symbols?.fonts).toEqual([expect.objectContaining({ script: 'symbols', missing: [0x2713] })]);
    });

    describe('LuaLaTeX instead of XeLaTeX', () => {
        it('is not taken silently', async () => {
            const emoji = await plan('Text 😀');
            expect(emoji).toMatchObject({
                args: expect.arrayContaining(['--pdf-engine=lualatex']),
                notice: { explanation: 'XeLaTeX would lose 😀.', actions: ['use-xelatex'] }
            });

            expect((await plan('$速 = 1$'))?.notice?.explanation).toBe('XeLaTeX would lose 速.');
            expect((await plan('Text 😀', { programs: ['lualatex'] }))?.notice).toBeUndefined();
            expect((await plan('中文'))?.notice).toBeUndefined();
        });

        it('can be chosen instead of the engine in the properties', async () => {
            const metadata = { 'pdf-engine': 'xelatex' };
            expect((await plan('Text 😀', { metadata }))?.warning?.actions).toEqual(['use-lualatex', 'check-again']);

            const profile = setPdfEngine(PDF, 'lualatex') as PandocExportProfile;
            await expect(plan('Text 😀', { metadata, profile })).resolves.toMatchObject({ engineSetBy: 'preset' });
        });

        it('does not depend on the LaTeX code of the user', async () => {
            for (const metadata of [{ 'header-includes': ['\\usepackage{zhspacing}'] }, { documentclass: 'oldthesis' }]) {
                expect((await plan('Text 😀', { metadata }))?.args[0]).toBe('--pdf-engine=lualatex');
            }
        });
    });

    it('keeps the engine of the user', async () => {
        const own = (engine: string, text = '中文') =>
            plan(text, { profile: { ...PDF, extraArgs: [`--pdf-engine=${engine}`] } });

        await expect(own('pdflatex')).resolves.toMatchObject({ args: [], fonts: [], engineSetBy: 'preset' });
        await expect(own('xelatex')).resolves.toMatchObject({ args: ['-V', 'CJKmainfont=Noto Serif CJK SC'] });
        await expect(own('typst')).resolves.toMatchObject({ args: [], fonts: [] });
        expect((await own('missing'))?.problem).toBeUndefined();
    });

    it('takes an engine from the properties, but no path', async () => {
        await expect(plan('Text', { metadata: { 'pdf-engine': 'xelatex' } }))
            .resolves.toMatchObject({ args: ['--pdf-engine=xelatex'], engineSetBy: 'note' });
        for (const engine of ['/tmp/evil', 'latexmk']) {
            await expect(plan('Text', { metadata: { 'pdf-engine': engine } }))
                .resolves.toMatchObject({ args: ['--pdf-engine=pdflatex'] });
        }
    });

    it('keeps the fonts of the user, and tells where they are set', async () => {
        const note = await plan('中文', { metadata: { CJKmainfont: 'My Font' } });
        expect(note?.args).toEqual(['--pdf-engine=xelatex']);
        expect(note?.fonts).toEqual([expect.objectContaining({ setBy: { value: 'My Font', source: 'note' } })]);

        const preset = await plan('中文', {
            profile: { ...PDF, extraArgs: ['-V', 'CJKmainfont=Preset Font'] },
            metadata: { CJKmainfont: 'My Font' }
        });
        expect(preset?.fonts[0].setBy).toEqual({ value: 'Preset Font', source: 'preset' });
    });

    it('takes the font of the text for CJK only if it is known to have the characters', async () => {
        const own = await plan('中文 text', { metadata: { mainfont: 'Other Han' } });
        expect(own?.args).toEqual(['--pdf-engine=xelatex']);
        expect(own?.fonts[0]).toMatchObject({ script: 'zh-Hans', family: 'Other Han', setBy: { source: 'note' } });

        // A font which only LaTeX finds is mostly a Latin one, with which all Chinese would be lost.
        const unknown = await plan('中文 text', { metadata: { mainfont: 'texgyrepagella-regular.otf' } });
        expect(unknown?.args).toEqual(['--pdf-engine=xelatex', '-V', 'CJKmainfont=Noto Serif CJK SC']);
        expect(unknown?.fonts[0]).toMatchObject({ script: 'zh-Hans', family: 'Noto Serif CJK SC', missing: [] });
        expect(unknown?.fonts[0].setBy).toBeUndefined();
    });

    describe('characters which the font of the user does not have', () => {
        const withFont = (text: string, extraArgs: string[], options: PlanOptions = {}) =>
            plan(text, { ...options, profile: { ...PDF, extraArgs } });

        it('come from another font if LuaLaTeX is installed', async () => {
            const result = await withFont('Привет', ['-V', 'mainfont=Latin Only']);

            expect(result?.args).toEqual(['--pdf-engine=lualatex', '-V', 'mainfontfallback=DejaVu Serif:']);
            expect(result?.warning).toBeUndefined();
        });

        it('are looked up once for each engine', async () => {
            const library = createLibrary(LATIN_FACE, ...FACES);
            const findMissing = jest.spyOn(library, 'findMissing');
            await withFont('Привет', ['-V', 'mainfont=Latin Only'], { library });

            // Once for XeLaTeX and once for LuaLaTeX, although the plan compares them twice.
            expect(findMissing).toHaveBeenCalledTimes(2);
        });

        it('are in a warning if there is no other way', async () => {
            const text = await withFont('Привет', ['-V', 'mainfont=Latin Only'], { programs: ['xelatex'] });
            expect(text?.args).toEqual(['--pdf-engine=xelatex']);
            expect(text?.problem).toBeUndefined();
            expect(text?.warning).toMatchObject({
                id: 'characters-missing',
                title: 'Some characters will be missing in the PDF.',
                explanation: '“Latin Only”, which is set in this preset, does not have П, в, е, и, р, т.'
            });

            const chinese = await plan('中文', { metadata: { CJKmainfont: 'dejavu serif' } });
            expect(chinese?.args).toEqual(['--pdf-engine=xelatex']);
            expect(chinese?.warning?.explanation)
                .toBe('“dejavu serif”, which is set in the properties of this note, does not have 中, 文.');
        });

        it('can also be some which the fonts of LaTeX have', async () => {
            const result = await withFont('Text ←', ['-V', 'mainfont=Latin Only'], { programs: ['xelatex'] });

            expect(result?.warning?.explanation).toBe('“Latin Only”, which is set in this preset, does not have ←.');
        });

        it('are not taken from the names of properties', async () => {
            const own = (source: string) => plan(source, { metadata: { mainfont: 'Noto Color Emoji' }, programs: ['xelatex'] });
            const faces = createFace('Only Thai', '');
            jest.spyOn(faces, 'readInfo').mockResolvedValue({ characters: [[0xe00, 0xe7f]], isMonospaced: false });
            const thai = (source: string) =>
                plan(source, { metadata: { mainfont: 'Only Thai' }, faces: [faces], programs: ['lualatex'] });

            expect((await own('Text'))?.warning).toBeUndefined();
            const lacking = async (source: string) => String.fromCodePoint(
                ...(await thai(source))!.fonts.find(({ script }) => script === 'other')!.characters);

            // The numbers of the pages are in each PDF.
            await expect(lacking('---\nmainfont: Only Thai\n---\n\n**ไทย**')).resolves.toBe('0123456789');
            await expect(lacking('ไทย and')).resolves.toBe('and0123456789');
        });

        it('are not guessed for a font which is not known', async () => {
            expect((await plan('中文', { metadata: { CJKmainfont: 'My Font' } }))?.warning).toBeUndefined();
        });
    });

    it('warns of characters which no font or engine can show', async () => {
        const withoutFont = await plan('Text 😀', { faces: [] });
        expect(withoutFont?.warning?.explanation).toBe('The plugin found no font with 😀.');
        expect(withoutFont?.warning?.links?.map(({ text }) => text)).toEqual(['Noto Color Emoji']);

        const own = await plan('Text 😀', { profile: { ...PDF, extraArgs: ['--pdf-engine=xelatex'] } });
        expect(own?.warning).toMatchObject({
            explanation: 'XeLaTeX cannot show 😀. LuaLaTeX can show 😀.',
            actions: ['use-lualatex', 'check-again'],
            links: undefined
        });
        expect((await plan('Text 😀'))?.warning).toBeUndefined();
    });

    it('leaves the fonts to a note which loads packages for them', async () => {
        await expect(plan('中文', { metadata: { 'header-includes': ['\\usepackage{xeCJK}'] } }))
            .resolves.toMatchObject({ args: ['--pdf-engine=xelatex'], fonts: [] });
    });

    it('chooses the fonts for a note whose packages set its language, and not a font', async () => {
        const polyglossia = { 'header-includes': ['\\usepackage{polyglossia}\\setmainlanguage{russian}'] };
        const own = { 'header-includes': ['\\usepackage{fontspec}\\setsansfont{DejaVu Sans}'] };

        expect((await plan('中文', { metadata: polyglossia }))?.fonts).not.toEqual([]);
        expect((await plan('中文', { metadata: own }))?.fonts).toEqual([]);
        for (const command of ['\\setmonofont{A}', '\\setCJKmainfont{A}', '\\setCJKsansfont{A}', '\\setmainfont{A}']) {
            expect((await plan('中文', { metadata: { 'header-includes': [command] } }))?.fonts).toEqual([]);
        }
    });

    it('leaves the fonts to a file with properties, which it does not read', async () => {
        for (const extraArgs of [['--metadata-file=fonts.yaml'], ['--metadata-file', 'fonts.yaml']]) {
            const profile = { ...PDF, extraArgs };
            const chinese = await plan('Привет 中文', { profile });
            expect(chinese).toMatchObject({ args: ['--pdf-engine=xelatex'], fonts: [] });
            expect(chinese?.warning).toBeUndefined();

            // Its fonts need one of the other engines, but there may be none in it.
            await expect(plan('Text', { profile })).resolves.toMatchObject({ args: ['--pdf-engine=xelatex'] });
            const basic = await plan('Text', { profile, programs: ['pdflatex'] });
            expect(basic).toMatchObject({ args: ['--pdf-engine=pdflatex'] });
            expect(basic?.problem).toBeUndefined();
        }
    });

    it('names the file of an engine which is not in PATH', async () => {
        const system = createSystem({
            findProgram: async name => name === 'pdflatex' ? '/home/me/.TinyTeX/bin/x86_64-linux/pdflatex' : undefined
        });

        await expect(plan('Text', { system })).resolves.toMatchObject({
            args: ['--pdf-engine=/home/me/.TinyTeX/bin/x86_64-linux/pdflatex']
        });
    });
});

interface PlanOptions {
    profile?: PandocExportProfile;
    metadata?: ExportVariables['metadata'];
    programs?: string[];
    faces?: FontFace[];
    remembered?: RememberedFonts;
    system?: ReturnType<typeof createSystem>;
    library?: ReturnType<typeof createLibrary>;
}

function plan(source: string, options: PlanOptions = {}) {
    const { profile = PDF, metadata, programs = LATEX, faces = FACES, remembered = {} } = options;
    const variables = buildExportVariables({
        metadataCache: { getCache: () => ({ frontmatter: metadata }) },
        currentFile: { path: 'note.md', name: 'note.md', basename: 'note' },
        outputPath: `/out/note${profile.extension}`,
        pluginDir: '/vault/plugin'
    });

    return planPdf(
        { profile, variables, source, env: { PATH: '/bin:/usr/bin' }, remembered },
        {
            system: options.system ?? createSystemWith(...programs),
            library: options.library ?? createLibrary(LATIN_FACE, ...faces)
        }
    );
}
