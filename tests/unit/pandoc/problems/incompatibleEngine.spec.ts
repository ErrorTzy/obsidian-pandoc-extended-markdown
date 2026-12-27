import { describe, expect, it } from '@jest/globals';

import { explainFailure } from '../../../../src/pandoc/core/problems/explainProblem';
import { findNeededEngines } from '../../../../src/pandoc/core/problems/incompatibleEngine';
import type { LatexEngine } from '../../../../src/pandoc/core/pdf/pdfOptions';
import { createRunResult } from '../guiFixture';
import { createSystemWith } from '../pdf/pdfFixture';

const ALL = ['pdflatex', 'xelatex', 'lualatex'];
/** What Pandoc wrote with TeX Live 2026. */
const ZHSPACING = 'Error producing PDF.\n! XeTeX required to use zhspacing.\nl.22 }\n';
const BIDI = 'Error producing PDF.\n! Fatal Package bidi Error: Oops! can not use luatex.\n(bidi)                      \n' +
    '(bidi)                      The bidi package requires XeTeX.\n\nType <return> to continue.\n ...\nl.64   }\n';
const LUAQUOTES = 'Error producing PDF.\n! Package luaquotes Error: You are using XeTeX but this package only works \n' +
    '(luaquotes)                with LuaTeX.\n\nSee the luaquotes package documentation for explanation.\n' +
    'Type  H <return>  for immediate help.\n ...\nl.31       \\MessageBreak with LuaTeX}{}\n';
const FONTSPEC = 'Error producing PDF.\n! Fatal Package fontspec Error: The fontspec package requires either XeTeX or\n' +
    '(fontspec)                      LuaTeX.\n(fontspec)                      \n' +
    '(fontspec)                      You must change your typesetting engine to,\n' +
    '(fontspec)                      e.g., "xelatex" or "lualatex" instead of\n' +
    '(fontspec)                      "latex" or "pdflatex".\n\nType <return> to continue.\nl.45 \\msg_fatal\n';
const UNDEFINED = 'Error producing PDF.\n! Undefined control sequence.\nl.5 \\foo\n';
const FONT_NOT_FOUND = 'Error producing PDF.\n! Package fontspec Error: \n' +
    '(fontspec)                The font "No Such Font" cannot be found; this may\n' +
    '(fontspec)                be but usually is not a fontspec bug. Either there\n' +
    '(fontspec)                is a typo in the font name/file, the font is not\n' +
    '(fontspec)                installed (correctly), or there is a bug in the\n' +
    '(fontspec)                underlying font loading engine (XeTeX/luaotfload).\n\n' +
    'For immediate help type H <return>.\n ...\n\nl.23 \\fi\n';
const INPUTENC = 'Error producing PDF.\n! Package inputenc Error: inputenc is not designed for xetex or luatex.\n' +
    '(inputenc)                only UTF-8 supported.\n\nSee the inputenc package documentation for explanation.\n' +
    'Type  H <return>  for immediate help.\n ...\n\nl.164 \\endinput\n\nTry running pandoc with --pdf-engine=xelatex.\n';

describe('the engine which a LaTeX package needs', () => {
    it.each<[string, LatexEngine, LatexEngine[]]>([
        [ZHSPACING, 'lualatex', ['xelatex']],
        [BIDI, 'lualatex', ['xelatex']],
        [LUAQUOTES, 'xelatex', ['lualatex']],
        [FONTSPEC, 'pdflatex', ['xelatex', 'lualatex']],
        ['! Emergency stop.\n<read *> \n         \nl.12 \\RequireXeTeX\n', 'lualatex', ['xelatex']],
        ['! Undefined control sequence.\nl.55 \\ifnum\\luatexversion\n', 'xelatex', ['lualatex']],
        ['! Undefined control sequence.\nl.9 \\pdfoutput\n', 'lualatex', ['pdflatex']]
    ])('is read from the error %#', (output, engine, needed) => {
        expect(findNeededEngines(output, engine)).toEqual(needed);
    });

    it.each([
        UNDEFINED,
        '! Undefined control sequence.\nl.50 This note is about XeLaTeX and \\foo\n',
        "! LaTeX Error: File `xetex-inputenc.sty' not found.\nl.7 \\usepackage\n",
        '! Package luatexja Error: Something else in LuaTeX.\nl.7 }\n',
        'XeTeX is fine'
    ])('is not guessed from other errors %#', output => {
        expect(findNeededEngines(output, 'lualatex')).toEqual([]);
    });

    it.each<[string, LatexEngine]>([
        [INPUTENC, 'xelatex'],
        [INPUTENC, 'lualatex'],
        ['! Package x Error: This does not work with XeTeX; nor with pdfTeX.\nl.7 }\n', 'lualatex'],
        ['! Package x Error: A bug of the engine (XeTeX/luaotfload).\nl.7 }\n', 'lualatex'],
        // A command of hyperref, which all engines have.
        ['! Undefined control sequence.\nl.63 \\pdfbookmark[1]{A}{b} \\undefinedthing\n', 'xelatex'],
        // LuaLaTeX has this one too.
        ['! Undefined control sequence.\nl.42 \\pdfcompresslevel\n', 'xelatex']
    ])('is not read from what an engine cannot do, nor from commands which others have too %#', (output, engine) => {
        expect(findNeededEngines(output, engine)).toEqual([]);
    });

    it('is not the reason if LaTeX names another one', async () => {
        for (const engine of ['xelatex', 'lualatex'] as const) {
            await expect(explain(FONT_NOT_FOUND, engine)).resolves.toMatchObject({
                id: 'font-not-found',
                title: 'LaTeX cannot find the font “No Such Font”.'
            });
        }
        await expect(explain(INPUTENC, 'xelatex')).resolves.toMatchObject({
            id: 'latex-failed',
            explanation: '! Package inputenc Error: inputenc is not designed for xetex or luatex.'
        });
    });

    it('is offered if it is installed', async () => {
        await expect(explain(ZHSPACING, 'lualatex')).resolves.toMatchObject({
            id: 'engine-incompatible',
            title: 'This export probably needs XeLaTeX.',
            explanation: 'A LaTeX package or class which it uses does not work with LuaLaTeX.',
            actions: ['use-xelatex', 'copy-details'],
            details: ZHSPACING.trim()
        });
        expect((await explain(FONTSPEC, 'pdflatex')).actions).toEqual(['use-xelatex', 'use-lualatex', 'copy-details']);

        const missing = await explain(ZHSPACING, 'lualatex', ['lualatex']);
        expect(missing.explanation).toContain('XeLaTeX is not installed.');
        expect(missing.actions).toEqual(['check-again', 'copy-details']);
    });

    it('may be another one if LaTeX does not say why it fails', async () => {
        await expect(explain(UNDEFINED, 'lualatex')).resolves.toMatchObject({
            id: 'latex-failed',
            actions: ['check-again', 'use-xelatex', 'copy-details'],
            hint: 'If a LaTeX package is the reason, it may not work with LuaLaTeX. You can try XeLaTeX.'
        });
        expect((await explain(UNDEFINED, 'lualatex', ['lualatex'])).hint).toBeUndefined();
        expect((await explain(UNDEFINED)).hint).toBeUndefined();
    });
});

function explain(stderr: string, engine?: LatexEngine, programs = ALL) {
    return explainFailure(createRunResult({ ok: false, stderr }), { system: createSystemWith(...programs), engine });
}
