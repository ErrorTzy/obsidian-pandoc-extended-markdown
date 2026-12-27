import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { applyFormatPlan, planFormat, WEB_RESOURCES } from '../../../../src/pandoc/core/formats/formatPlan';
import { drawFormulas } from '../../../../src/pandoc/core/formats/htmlMath';
import type { FormulaMemory } from '../../../../src/pandoc/core/formats/htmlMath';
import { embedMathFonts } from '../../../../src/pandoc/core/formats/mathStyles';
import { addTableLines } from '../../../../src/pandoc/core/formats/wordTemplate';
import type { PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import { VARIABLES } from '../draftFixture';

const PROFILE = { id: 'x', name: 'X', type: 'pandoc' as const, extension: '.html', to: 'html' };
const TABLE = '```\na\nb\n```\n\n| a | b |\n|---|---|\n';

describe('what a type of file needs', () => {
    it('is no download for formulas, unless the user has chosen how they are shown', () => {
        expect(plan('html', '$x$')).toEqual({ args: ['--math-method=mathml'], drawsMath: true });
        expect(plan('html', 'text')).toBeUndefined();
        for (const own of ['--mathjax', '--katex=/k/', '--mathml', '--math-method=webtex']) {
            expect(plan('html', '$x$', { extraArgs: [own] })).toBeUndefined();
        }
    });

    it.each([
        ['3.14', '--math-method=mathml'], ['3.11', '--math-method=mathml'], ['4.0.1', '--math-method=mathml'],
        ['3.10.2', '--mathml'], ['3.9', '--mathml'], ['2.19.2', '--mathml']
    ])('names MathML as Pandoc %s wants it', (pandocVersion, option) => {
        expect(planFormat({ profile: PROFILE, variables: VARIABLES, source: '$x$', pandocVersion }))
            .toEqual({ args: [option], drawsMath: true });
    });

    it('is left out if the user has removed it, however their Pandoc named it then', () => {
        const formulas = plan('html', '$x$');
        expect(applyFormatPlan(PROFILE, formulas).extraArgs).toEqual(['--math-method=mathml']);
        for (const [removed, option] of [['--mathml', '--mathml'], ['--math-method mathml', '--math-method=mathml']]) {
            const profile = { ...PROFILE, withoutArgs: [removed] };
            for (const pandocVersion of ['3.10', '3.14']) {
                const plan = planFormat({ profile, variables: VARIABLES, source: '$x$', pandocVersion });
                // The dialog finds what was removed by its name.
                expect(plan).toEqual({ args: [option], drawsMath: false });
                expect(applyFormatPlan(profile, plan).extraArgs).toEqual([]);
            }
        }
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
        // Such a folder can have a `reference.docx`, which the option would replace.
        expect(plan('docx', '', { extraArgs: ['--data-dir=/mine'] }, 'lines.docx')).toBeUndefined();
        expect(plan('docx', '', { extraArgs: ['--data-dir', '/mine'] }, 'lines.docx')).toBeUndefined();
        expect(plan('docx', '')).toBeUndefined();
    });

    it('is the filter for slides with both code and tables', () => {
        expect(plan('pptx', TABLE)?.args).toEqual(['--lua-filter', '${luaFilterDir}/SlideTables.lua']);
        expect(plan('pptx', TABLE.replace(/\n/g, '\r\n'))?.args).toEqual(['--lua-filter', '${luaFilterDir}/SlideTables.lua']);
        expect(plan('pptx', '| a |\n|---|\n')).toBeUndefined();
        expect(plan('docx', TABLE)).toBeUndefined();
    });

    it('is no filter for a table which is drawn in code, and for the lines of properties', () => {
        expect(plan('pptx', '```\n| a | b |\n|---|---|\n```\n')).toBeUndefined();
        expect(plan('pptx', '---\ntitle: x\n---\n\n```\na\nb\n```\n')).toBeUndefined();
    });

    it.each([['spaces', ' '], ['tabs', '\t'], ['cells', '| '], ['backticks', '`']])(
        'is found in a time which grows with the length of the note, also for a line of 200,000 %s',
        (_name, part) => {
            const start = Date.now();
            plan('pptx', `\`\`\`\na\nb\n\`\`\`\n${part.repeat(200_000)}x`);
            plan('html', part.repeat(200_000));
            expect(Date.now() - start).toBeLessThan(1000);
        }
    );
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

    const formula = (tex: string, isDisplay = false) => isDisplay ?
        `<math display="block" xmlns="x"><semantics><mi>x</mi><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>` :
        `<span class="math inline">$${tex}$</span>`;
    const page = (...formulas: string[]) => `<head></head>${formulas.map(text => `<p>${text}</p>`).join('')}`;

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('are drawn in the order of the page', async () => {
        const seen: string[] = [];
        await drawFormulas(page(formula('a'), formula('b', true), formula('c')), tex => `${seen.push(tex)}`, async () => '');
        expect(seen).toEqual(['a', 'b', 'c']);
    });

    it('are drawn once if they are alike, unless one can number, name, or define something', async () => {
        const draw = jest.fn((tex: string, isDisplay: boolean) => `<b>${tex}${isDisplay}${draw.mock.calls.length}</b>`);
        const html = await drawFormulas(
            page(formula('x'), formula('x'), formula('x', true), formula('\\tag{1} y'), formula('\\tag{1} y')), draw, async () => ''
        );
        expect(draw.mock.calls.map(([tex, isDisplay]) => [tex, isDisplay]))
            .toEqual([['x', false], ['x', true], ['\\tag{1} y', false], ['\\tag{1} y', false]]);
        expect(html).toContain('<p><b>xfalse1</b></p><p><b>xfalse1</b></p><p><b>xtrue2</b></p>');

        for (const stateful of ['\\begin{equation}a\\end{equation}', '\\label{a}', 'see \\eqref{a}']) {
            draw.mockClear();
            await drawFormulas(page(formula(stateful), formula(stateful)), draw, async () => '');
            expect(draw).toHaveBeenCalledTimes(2);
        }
        // The same text can mean something else after a definition.
        draw.mockClear();
        await drawFormulas(page(formula('\\R'), formula('\\renewcommand{\\R}{S}'), formula('\\R')), draw, async () => '');
        expect(draw).toHaveBeenCalledTimes(3);
    });

    it('give other work its turn after some time, and stop if the export is cancelled', async () => {
        let time = 0;
        jest.spyOn(Date, 'now').mockImplementation(() => time);
        const draw = jest.fn((tex: string) => {
            time += 5;
            return `<b>${tex}</b>`;
        });
        const texts = Array.from({ length: 12 }, (_value, index) => formula(`x_${index}`));
        const pause = jest.fn(async () => undefined);
        expect(await drawFormulas(page(...texts), draw, async () => '', { pause })).toContain('<b>x_11</b>');
        expect(pause.mock.calls.length).toBeGreaterThanOrEqual(3);
        expect(pause.mock.calls.length).toBeLessThan(12);

        const stop = new AbortController();
        draw.mockClear();
        const cancelled = await drawFormulas(page(...texts), draw, async () => '', {
            pause: async () => stop.abort(), signal: stop.signal
        });
        expect(cancelled).toBe(page(...texts));
        expect(draw.mock.calls.length).toBeLessThan(12);
    });

    it('are not drawn again for the next page with the same formulas', async () => {
        const memory: FormulaMemory = {};
        const draw = jest.fn((tex: string) => `<b>${tex}</b>`);
        const css = jest.fn(async (drawn: string) => `/* ${drawn.length} */`);
        const first = await drawFormulas(page(formula('a'), formula('\\label{b}')), draw, css, { memory });
        const again = await drawFormulas(`<title>New</title>${page(formula('a'), formula('\\label{b}'))}`, draw, css, { memory });
        expect(again).toBe(`<title>New</title>${first}`);
        expect(draw).toHaveBeenCalledTimes(2);
        expect(css).toHaveBeenCalledTimes(1);

        await drawFormulas(page(formula('\\label{b}'), formula('a')), draw, css, { memory });
        expect(draw).toHaveBeenCalledTimes(4);
        // What could not be drawn is tried again.
        const failing = jest.fn(() => undefined);
        await drawFormulas(page(formula('c')), failing, css, { memory });
        await drawFormulas(page(formula('c')), failing, css, { memory });
        expect(failing).toHaveBeenCalledTimes(2);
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
