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
        ['pandoc-old', 'filters', 'Error running filter /p/SlideTables.lua:\nattempt to call a nil value'],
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

    it.each([
        // What Pandoc 3.14 wrote for a folder which cannot be written.
        ['pandoc: ro/x.html: withFile: permission denied (Permission denied)', '“ro/x.html” is protected or in use. '],
        ['pandoc.exe: C:\\out\\note.docx: withBinaryFile: resource busy (file is locked)',
            '“C:\\out\\note.docx” is protected or in use. '],
        ['pandoc.exe: C:\\Users\\me\\x.md: withBinaryFile: does not exist (No such file or directory)',
            'The export needs “C:\\Users\\me\\x.md”. '],
        ['pandoc: x.md: withFile: does not exist (No such file or directory)\r\n', 'The export needs “x.md”. ']
    ])('names the file without the program: %s', async (stderr, start) => {
        expect((await explain({ stderr })).explanation.startsWith(start)).toBe(true);
    });

    it('reads a message which LaTeX has broken into lines of 79 characters', async () => {
        // What Pandoc wrote for a package with a long name, with the line ends of Windows.
        const stderr = 'Error producing PDF.\r\n' +
            '! LaTeX Error: File `a-very-long-package-name-which-does-not-exist-and-goes-bey\r\n' +
            "ond-seventy-nine-columns.sty' not found.\r\n\r\nType X to quit or <RETURN> to proceed,\r\n" +
            'or enter new name. (Default extension: sty)\r\n\r\nEnter file name: \r\n! Emergency stop.\r\n' +
            '<read *> \r\n         \r\nl.43 \\usepackage\r\n';

        await expect(explain({ stderr })).resolves.toMatchObject({
            id: 'package-missing',
            title: 'The LaTeX package “a-very-long-package-name-which-does-not-exist-and-goes-beyond-seventy-nine-columns” ' +
                'is missing.',
            details: stderr.trim()
        });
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
        await expect(explain({ stderr }, { engineSetBy: 'preset' })).resolves.toMatchObject({
            id: 'engine-missing',
            title: '“xelatex” is not installed.',
            actions: ['use-automatic', 'check-again', 'copy-details']
        });
        const failed = await explain({ stderr: 'Error producing PDF.\n! Undefined control sequence.' }, { engineSetBy: 'preset' });
        expect(failed.actions[0]).toBe('use-automatic');
    });

    it('tells how the Flatpak of Obsidian gets LaTeX, as it cannot use that of the system', async () => {
        const stderr = "'pdflatex' not found. Please select a different --pdf-engine or install 'pdflatex'";
        const info = '[Application]\nname=md.obsidian.Obsidian\nruntime=runtime/org.freedesktop.Platform/x86_64/26.08\n';
        const flatpak = (text: string) => createSystem({
            findProgram: async name => name === 'apt' ? '/usr/bin/apt' : undefined,
            readText: async path => path === '/.flatpak-info' ? text : Promise.reject(new Error('ENOENT'))
        });

        const problem = await explain({ stderr }, { system: flatpak(info) });
        expect(problem).toMatchObject({
            id: 'latex-missing',
            installCommand: 'flatpak install flathub org.freedesktop.Sdk.Extension.texlive//26.08',
            url: 'https://github.com/flathub/org.freedesktop.Sdk.Extension.texlive',
            actions: ['get-latex', 'check-again']
        });
        expect(problem.explanation).toContain('Flatpak');
        expect(problem.explanation).toContain('start Obsidian again');
        // Without the version, Flatpak asks for it.
        expect((await explain({ stderr }, { system: flatpak('[Application]\n') })).installCommand)
            .toBe('flatpak install flathub org.freedesktop.Sdk.Extension.texlive');

        const system = createSystem({
            findProgram: async name => name === 'apt' ? '/usr/bin/apt' : undefined,
            readText: () => Promise.reject(new Error('ENOENT'))
        });
        expect((await explain({ stderr }, { system })).installCommand).toBe('sudo apt install texlive-xetex texlive-luatex lmodern');
        const mac = flatpak(info);
        mac.platform = () => ({ os: 'mac' });
        expect((await explain({ stderr }, { system: mac })).explanation).toContain('BasicTeX');
    });

    it('names the note if its properties name an engine which is missing', async () => {
        const stderr = "'typst' not found. Please select a different --pdf-engine or install 'typst'";

        await expect(explain({ stderr }, { engineSetBy: 'note' })).resolves.toEqual({
            id: 'engine-missing',
            title: '“typst” is not installed.',
            explanation: 'The property pdf-engine of this note names it. Install it, or remove the property, ' +
                'and the plugin chooses a program which is installed.',
            actions: ['check-again', 'copy-details'],
            details: stderr
        });
    });

    it('offers another engine for a character which pdfLaTeX does not know', async () => {
        // What Pandoc wrote for a zero width space in a block of code.
        const stderr = 'Error producing PDF.\n! LaTeX Error: Unicode character \u200b (U+200B)\n' +
            '               not set up for use with LaTeX.\n\nSee the LaTeX manual or LaTeX Companion for explanation.\n' +
            'Type  H <return>  for immediate help.\n ...\n\nl.62 \\end{verbatim}\n';
        const explainWith = (programs: string[], context: Partial<ProblemContext> = {}) =>
            explain({ stderr }, { engine: 'pdflatex', system: createSystemWith(...programs), ...context });

        await expect(explainWith(['pdflatex', 'xelatex', 'lualatex'])).resolves.toMatchObject({
            id: 'characters-missing',
            explanation: 'pdfLaTeX does not know U+200B.',
            hint: 'XeLaTeX knows more characters.',
            actions: ['use-xelatex', 'copy-details']
        });
        expect((await explainWith(['pdflatex', 'lualatex'])).actions).toEqual(['use-lualatex', 'copy-details']);
        expect((await explainWith(['pdflatex'])).actions).toEqual(['copy-details']);
        // The plugin chooses a better engine than the preset.
        const own = await explainWith(['pdflatex', 'xelatex'], { engineSetBy: 'preset' });
        expect(own).toMatchObject({ actions: ['use-automatic', 'copy-details'] });
        expect(own.hint).toBeUndefined();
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

    it('tells how to install a file of LaTeX which is not a package', async () => {
        const stderr = "! LaTeX Error: File `ctexbook.cls' not found.";
        const explainOn = (system: ProblemContext['system'], text = stderr) => explain({ stderr: text }, { system });

        // The packages of Fedora and openSUSE say which files they have, with the ending.
        await expect(explainOn(createSystemWith('dnf'))).resolves.toMatchObject({
            title: 'The LaTeX class “ctexbook” is missing.',
            installCommand: "sudo dnf install 'tex(ctexbook.cls)'"
        });
        const fedora = await explainOn(createSystemWith('dnf'), "! LaTeX Error: File `xeCJK.sty' not found.");
        expect(fedora.installCommand).toBe("sudo dnf install 'tex(xeCJK.sty)'");
        const babel = await explainOn(createSystemWith('zypper'), "! LaTeX Error: File `russianb.ldf' not found.");
        expect(babel).toMatchObject({
            title: 'The LaTeX file “russianb.ldf” is missing.',
            installCommand: "sudo zypper install 'tex(russianb.ldf)'"
        });
    });

    it('has no command for a package if it would be a guess', async () => {
        const commandFor = async (file: string, system: ProblemContext['system']) =>
            (await explain({ stderr: `! LaTeX Error: File \`${file}' not found.` }, { system })).installCommand;
        const mac = createSystem({ platform: () => ({ os: 'mac' }) });

        // What comes with LuaLaTeX is not in the packages of XeLaTeX.
        expect(await commandFor('luaotfload.sty', createSystemWith('apt'))).toBe('sudo apt install texlive-luatex');
        expect(await commandFor('luaotfload.sty', createSystemWith('pacman'))).toBe('sudo pacman -S texlive-luatex');
        expect(await commandFor('nosuchpkg.sty', createSystemWith('apt'))).toBeUndefined();
        expect(await commandFor('nosuchpkg.sty', createSystemWith('pacman'))).toBeUndefined();
        // Only a package of TeX Live is often named like its file.
        expect(await commandFor('ctexbook.cls', mac)).toBe('tlmgr search --global --file /ctexbook.cls');
        expect(await commandFor('nosuchpkg.sty', mac)).toBe('sudo tlmgr install nosuchpkg');
    });

    it('installs what LuaLaTeX needs together with LaTeX', async () => {
        const stderr = "'pdflatex' not found. Please select a different --pdf-engine or install 'pdflatex'";

        expect((await explain({ stderr }, { system: createSystemWith('apt') })).installCommand)
            .toBe('sudo apt install texlive-xetex texlive-luatex lmodern');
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

    it('does not take a place in a font of pdfLaTeX for a character of the note', () => {
        // What Pandoc wrote for `Foo™` and `ĳ` in code.
        const places = '[WARNING] Missing character: There is no \u0097 (U+0097) in font ts1-lmtt10!\n' +
            '[WARNING] Missing character: There is no ¼ (U+00BC) in font ec-lmtt10!\n';
        const character = '[WARNING] Missing character: There is no ✓ (U+2713) (U+2713) in font [lmmono10-regular]:!\n';

        expect(explainWarnings(places, { canChooseFont: true })).toMatchObject({
            id: 'characters-missing',
            title: 'Some characters are missing in the PDF.',
            explanation: 'LaTeX does not say which characters its own fonts lack.',
            actions: ['copy-details']
        });
        expect(explainWarnings(places + character, { canChooseFont: true })).toMatchObject({
            explanation: 'The fonts do not have ✓. LaTeX does not say which characters its own fonts lack.',
            actions: ['choose-font', 'copy-details']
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
