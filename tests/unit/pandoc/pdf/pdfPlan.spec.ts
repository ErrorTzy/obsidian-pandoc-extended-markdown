import { describe, expect, it } from '@jest/globals';

import { buildExportVariables } from '../../../../src/pandoc/core/export/variables';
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
            installCommand: 'sudo apt install texlive-xetex lmodern',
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

    it('leaves the fonts to a note which loads packages for them', async () => {
        await expect(plan('中文', { metadata: { 'header-includes': ['\\usepackage{xeCJK}'] } }))
            .resolves.toMatchObject({ args: ['--pdf-engine=xelatex'], fonts: [] });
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
        { system: options.system ?? createSystemWith(...programs), library: createLibrary(LATIN_FACE, ...faces) }
    );
}
