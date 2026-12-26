import { describe, expect, it } from '@jest/globals';

import { explainFailure, explainWarnings } from '../../../../src/pandoc/core/problems/explainProblem';
import { problemActionLabel } from '../../../../src/pandoc/core/problems/types';
import type { ProblemContext } from '../../../../src/pandoc/core/problems/explainProblem';
import { createRunResult, createSystem } from '../guiFixture';
import { createSystemWith } from '../pdf/pdfFixture';

const FONT_ERROR = `Error producing PDF.
! Package fontspec Error: 
(fontspec)                The font "No Such Font" cannot be
(fontspec)                found; this may be but usually is not a
(fontspec)                fontspec bug.`;

describe('explanation of a failure', () => {
    it.each([
        ['characters-missing', '中', 'Error producing PDF.\n! LaTeX Error: Unicode character 中 (U+4E2D)\n not set up for use with LaTeX.'],
        ['font-not-found', 'installed', FONT_ERROR],
        ['package-missing', 'part of all packages', "Error producing PDF.\n! LaTeX Error: File `nosuchpkg.sty' not found."],
        ['latex-failed', '! Undefined control sequence.', 'Error producing PDF.\n! Undefined control sequence.\nl.5 \\foo'],
        ['pandoc-old', 'too old', 'Unknown option --embed-foo.\nTry pandoc --help for more information.'],
        ['pandoc-old', 'too old', "Unknown output format 'typst'"],
        ['pandoc-old', 'filters', 'Error running filter /p/CustomLabelList.lua:\nattempt to call a nil value'],
        ['file-missing', 'no.lua', "Error running filter 'no.lua':\ncannot open no.lua: No such file or directory"],
        ['file-missing', 'no.bib', "File 'no.bib' not found in resource path"],
        ['file-missing', 'note.md', 'pandoc: note.md: withBinaryFile: does not exist (No such file or directory)'],
        ['file-locked', '/out/note.docx', 'pandoc: /out/note.docx: withBinaryFile: permission denied (Permission denied)'],
        ['file-locked', 'Word', 'pandoc.exe: C:\\out\\note.docx: withBinaryFile: resource busy (file is locked)'],
        ['properties-invalid', '---', 'Error parsing YAML metadata at "y.md" (line 1, column 1):'],
        ['style-missing', 'names it', "File 'institute.csl' not found in resource path"],
        ['style-invalid', 'not a citation style', 'CiteprocParseError: No citation element present'],
        ['source-invalid', 'near line 4', "Error reading bibliography file 'k.bib':\n(line 4, column 9):\nunexpected '('"],
        ['unknown', 'Something new.', 'HasCallStack backtrace:\nSomething new.\nMore']
    ])('says what is wrong: %s, %s', async (id, explanation, stderr) => {
        const problem = await explain({ stderr });

        expect(problem).toMatchObject({ id, details: stderr });
        expect(problem.explanation).toContain(explanation);
        expect(problem.actions).toContain('copy-details');
        // The title is for people who do not know the messages of the programs.
        expect(problem.title).not.toMatch(/withBinaryFile|YAML|stderr/);
    });

    it('helps to install Pandoc on each system', async () => {
        const commands = await Promise.all((['windows', 'mac', 'linux', 'unknown'] as const).map(async os => {
            const system = createSystem({ platform: () => ({ os }), findProgram: async name => name });
            return (await explain({ isMissing: true }, { system })).installCommand;
        }));

        expect(commands).toEqual([
            'winget install --exact --id JohnMacFarlane.Pandoc', 'brew install pandoc', 'sudo apt install pandoc', undefined
        ]);
        await expect(explain({ isMissing: true }, { system: createSystemWith('dnf') })).resolves.toMatchObject({
            id: 'pandoc-missing',
            actions: ['get-pandoc', 'check-again', 'locate-pandoc'],
            installCommand: 'sudo dnf install pandoc'
        });
    });

    it('offers the automatic engine if the preset names another one', async () => {
        const stderr = "'xelatex' not found. Please select a different --pdf-engine or install 'xelatex'";

        await expect(explain({ stderr })).resolves.toMatchObject({ id: 'latex-missing' });
        await expect(explain({ stderr }, { hasOwnEngine: true })).resolves.toMatchObject({
            id: 'engine-missing',
            title: '“xelatex” is not installed.',
            actions: ['use-automatic', 'check-again', 'copy-details']
        });
        const failed = await explain({ stderr: 'Error producing PDF.\n! Undefined control sequence.' }, { hasOwnEngine: true });
        expect(failed.actions[0]).toBe('use-automatic');
    });

    it('offers another font only if the user can choose one here', async () => {
        expect((await explain({ stderr: FONT_ERROR }, { canChooseFont: true })).actions).toContain('choose-font');
        expect((await explain({ stderr: FONT_ERROR })).actions).not.toContain('choose-font');
    });

    it('tells how to install a LaTeX package', async () => {
        const stderr = "! LaTeX Error: File `soul.sty' not found.";
        const commandOn = async (system: ProblemContext['system']) => (await explain({ stderr }, { system })).installCommand;

        expect(await commandOn(createSystemWith('apt'))).toBe('sudo apt install texlive-plain-generic');
        expect(await commandOn(createSystemWith('dnf'))).toBe("sudo dnf install 'tex(soul.sty)'");
        expect(await commandOn(createSystem({ platform: () => ({ os: 'mac' }) }))).toBe('sudo tlmgr install soul');
        expect((await explain({ stderr: "! File `a;b.sty' not found." }, { system: createSystemWith('apt') })).installCommand)
            .toBeUndefined();
    });

    it('has a text without any output', async () => {
        await expect(explain({})).resolves.toMatchObject({ id: 'unknown', explanation: 'There was no message.' });
    });
});

describe('explanation of warnings', () => {
    it('names missing characters once', () => {
        const line = '[WARNING] Missing character: There is no 中 (U+4E2D) (U+4E2D) in font [lmroman10-regular]:+tlig;!\n';

        expect(explainWarnings(line + line + line.replace('中', '文'), { canChooseFont: true })).toMatchObject({
            id: 'characters-missing',
            explanation: 'The fonts do not have 中, 文.',
            actions: ['choose-font', 'copy-details'],
            details: expect.stringContaining('\n')
        });
    });

    it('names missing images', () => {
        const stderr = '[WARNING] Could not fetch resource a b.png: replacing image with description\n' +
            '[WARNING] Could not fetch resource c.png\n';

        expect(explainWarnings(stderr, {})?.explanation).toContain('a b.png, c.png');
    });

    it('ignores what the user need not know', () => {
        expect(explainWarnings('[WARNING] Deprecated: --mathjax\n', {})).toBeUndefined();
        expect(explainWarnings('', {})).toBeUndefined();
    });
});

it('names actions by what they do', () => {
    const problem = { id: 'file-locked' as const, title: '', explanation: '', actions: [] };

    expect(problemActionLabel(problem, 'check-again')).toBe('Try again');
    expect(problemActionLabel({ ...problem, id: 'pandoc-missing' }, 'check-again')).toBe('Check again');
});

function explain(result: Parameters<typeof createRunResult>[0], context: Partial<ProblemContext> = {}) {
    return explainFailure(createRunResult({ ok: false, ...result }), { system: createSystemWith(), ...context });
}

describe('sources which are missing in the list', () => {
    it('are named once', () => {
        const stderr = '[WARNING] Citeproc: citation hewitt not found\n[WARNING] Citeproc: citation hewitt not found\n';
        expect(explainWarnings(stderr, {})).toMatchObject({
            id: 'sources-unknown',
            title: 'A source was not found.',
            explanation: 'The list of sources does not have “hewitt”. The file has a question mark there.'
        });
    });
});
