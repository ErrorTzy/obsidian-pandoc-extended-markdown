import { describe, expect, it } from '@jest/globals';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { applyFormatPlan, planFormat, WEB_RESOURCES } from '../../../../src/pandoc/core/formats/formatPlan';
import { drawFormulas } from '../../../../src/pandoc/core/formats/htmlMath';
import { embedMathFonts } from '../../../../src/pandoc/core/formats/mathStyles';
import { addTableLines } from '../../../../src/pandoc/core/formats/wordTemplate';
import type { PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import { VARIABLES } from '../draftFixture';

const TABLE = '```\na\nb\n```\n\n| a | b |\n|---|---|\n';

describe('what a type of file needs', () => {
    it('is no download for formulas, unless the user has chosen how they are shown', () => {
        expect(plan('html', '$x$')).toEqual({ args: ['--mathml'], drawsMath: true });
        expect(plan('html', 'text')).toBeUndefined();
        for (const own of ['--mathjax', '--katex=/k/', '--mathml', '--math-method=webtex']) {
            expect(plan('html', '$x$', { extraArgs: [own] })).toBeUndefined();
        }
    });

    it('is left out if the user has removed it', () => {
        const profile = { id: 'x', name: 'X', type: 'pandoc' as const, extension: '.html', to: 'html' };
        const formulas = plan('html', '$x$');
        expect(applyFormatPlan(profile, formulas).extraArgs).toEqual(['--mathml']);
        expect(applyFormatPlan({ ...profile, withoutArgs: ['--mathml'] }, formulas).extraArgs).toEqual([]);
    });

    it('is no download for slides in one file', () => {
        const extraArgs = ['--embed-resources'];
        const reveal = ['--variable', 'revealjs-url=reveal.js', '--resource-path', WEB_RESOURCES];
        expect(plan('revealjs', 'text', { extraArgs })).toEqual({ args: reveal, drawsMath: false });
        expect(plan('revealjs', 'text')).toBeUndefined();
        expect(plan('revealjs', 'text', { extraArgs: [...extraArgs, '-V', 'revealjs-url=/mine'] })).toBeUndefined();
    });

    it('is the Word file with lines, unless the user has one', () => {
        expect(plan('docx', '', {}, 'lines.docx')?.args).toEqual(['--reference-doc', 'lines.docx']);
        expect(plan('docx', '', { extraArgs: ['--reference-doc=own.docx'] }, 'lines.docx')).toBeUndefined();
        expect(plan('docx', '', { extraArgs: ['-d', 'own.yaml'] }, 'lines.docx')).toBeUndefined();
        expect(plan('docx', '')).toBeUndefined();
    });

    it('is the filter for slides with both code and tables', () => {
        expect(plan('pptx', TABLE)?.args).toEqual(['--lua-filter', '${luaFilterDir}/SlideTables.lua']);
        expect(plan('pptx', '| a |\n|---|\n')).toBeUndefined();
        expect(plan('docx', TABLE)).toBeUndefined();
    });
});

describe('formulas of a web page', () => {
    const MATHML = '<math display="block" xmlns="x"><semantics><mi>x</mi>' +
        '<annotation encoding="application/x-tex">a &lt; b \\tag{1}</annotation></semantics></math>';
    const PLAIN = '<span\nclass="math inline">$\\ce{H2O} &amp; $</span>';

    it('are replaced, also those which Pandoc could not read', async () => {
        const seen: unknown[] = [];
        const html = await drawFormulas(`<head></head><p>${MATHML}${PLAIN}</p>`, (tex, isDisplay) => {
            seen.push([tex, isDisplay]);
            return `<b>${seen.length}$&</b>`;
        }, async drawn => `/* ${drawn} */`);

        expect(seen).toEqual([['a < b \\tag{1}', true], ['\\ce{H2O} & ', false]]);
        expect(html).toBe('<head><style>\n/* <b>1$&</b><b>2$&</b> */\n</style>\n</head><p><b>1$&</b><b>2$&</b></p>');
    });

    it('stay as they are if they cannot be drawn', async () => {
        const html = `<p>${MATHML}</p>`;
        expect(await drawFormulas(html, () => undefined, async () => 'never')).toBe(html);
    });

    it('come with only the fonts which they use', async () => {
        const face = (family: string) => `@font-face /* 1 */ {\n font-family: ${family};\n src: url("app://x/${family}.woff") format("woff");\n}`;
        const css = ['.TEX-I { color: red; }', ...['MJXZERO', 'MJXTEX', 'MJXTEX-I', 'MJXTEX-S1', 'MJXTEX-B'].map(face)].join('\n');
        const embed = (html: string) => embedMathFonts(css, html, async url => `data:${url.slice(8)}`);

        const italic = await embed('<mjx-c class="mjx-c1D465 TEX-I"></mjx-c>');
        expect(italic.match(/data:[^"]+/g)).toEqual(['data:MJXZERO.woff', 'data:MJXTEX.woff', 'data:MJXTEX-I.woff']);
        expect(italic).toContain('.TEX-I { color: red; }');
        expect(italic).not.toContain('app://');
        expect(await embed('<mjx-stretchy-v>')).toContain('data:MJXTEX-S1.woff');
    });
});

describe('the Word file of Pandoc', () => {
    const create = (style: string) => zipSync({ 'word/styles.xml': strToU8(`<w:styles>${style}</w:styles>`) });
    const STYLE = '<w:style w:type="table" w:default="1" w:styleId="Table"><w:tblPr>\n<w:tblInd w:w="0" w:type="dxa" />' +
        '<w:tblCellMar/></w:tblPr><w:tcBorders><w:bottom w:val="single" /></w:tcBorders></w:style>';

    it('gets lines for tables', () => {
        const styles = strFromU8(unzipSync(addTableLines(create(STYLE))!)['word/styles.xml']);
        expect(styles).toMatch(/<w:tblInd [^>]*\/><w:tblBorders><w:top [^>]*\/><w:bottom [^>]*\/><\/w:tblBorders><w:tblCellMar\/>/);
        expect(styles).toContain('<w:tcBorders><w:bottom w:val="single" w:sz="4"');
    });

    it('is not used if it is not as expected', () => {
        expect(addTableLines(create('<w:style w:styleId="Other"></w:style>'))).toBeUndefined();
        expect(addTableLines(zipSync({}))).toBeUndefined();
    });
});

function plan(to: string, source: string, profile: Partial<PandocExportProfile> = {}, wordTemplate?: string) {
    return planFormat({
        profile: { id: 'x', name: 'X', type: 'pandoc', extension: '.x', to, ...profile }, variables: VARIABLES, source, wordTemplate
    });
}
