import { describe, expect, it } from '@jest/globals';

import { listOptionEntries } from '../../../../src/pandoc/core/options/optionEntries';
import { addPastedRows, parsePastedArguments } from '../../../../src/pandoc/core/options/pastedArguments';
import { compileProfileDraft, createProfileDraft } from '../../../../src/pandoc/core/profileDraft';
import { buildCommandLine } from '../../../../src/pandoc/core/args/commandLine';
import type { ExportProfile } from '../../../../src/pandoc/core/export/types';
import { DEFAULT_EXPORT_PROFILES } from '../../../../src/pandoc/core/settings/defaultProfiles';
import type { ProfileDraft } from '../../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { createDraft, VARIABLES } from '../draftFixture';

describe('pasted arguments', () => {
    it('are read like in a shell, without the files and formats', () => {
        const text = 'pandoc note.md -f markdown --to=pdf -o "my file.pdf" -s --toc --toc-depth=2 \\\n' +
            '-V geometry:margin=2cm -Vfontsize=11pt -M "title=A \'b\' c" --css \'my style.css\'';

        expect(parsePastedArguments(text, BUNDLED_CATALOG)).toEqual({
            rows: [
                { key: '--standalone', value: '' },
                { key: '--toc', value: '' },
                { key: '--toc-depth', value: '2' },
                { key: '--variable', value: 'geometry:margin=2cm' },
                { key: '--variable', value: 'fontsize=11pt' },
                { key: '--metadata', value: 'title=A \'b\' c' },
                { key: '--css', value: 'my style.css' }
            ],
            unknown: [],
            skipped: ['note.md', '--from', '--to', '--output']
        });
    });

    it('keeps what Pandoc does not know', () => {
        const sparkle = { key: '--sparkle', value: 'much' };

        expect(parsePastedArguments('--sparkle much --toc', BUNDLED_CATALOG)).toEqual({
            rows: [sparkle, { key: '--toc', value: '' }], unknown: [sparkle], skipped: []
        });
        // As the next argument, Pandoc could take the value for an input file.
        expect(compileProfileDraft(createDraft([['--sparkle', 'much']]), BUNDLED_CATALOG))
            .toMatchObject({ extraArgs: ['--sparkle=much'] });
    });

    it('keeps the backslashes of Windows', () => {
        expect(parsePastedArguments('--css=C:\\Styles\\a.css', BUNDLED_CATALOG).rows)
            .toEqual([{ key: '--css', value: 'C:\\Styles\\a.css' }]);
    });

    it.each([
        ['-sN note.md -o out.html', [['--standalone', ''], ['--number-sections', '']], ['note.md', '--output']],
        ['-sNV fontsize=12pt', [['--standalone', ''], ['--number-sections', ''], ['--variable', 'fontsize=12pt']], []],
        ['-Nfalse', [['--number-sections', 'false']], []],
        ['-so out.html --toc', [['--standalone', ''], ['--toc', '']], ['--output']]
    ])('take the letters of %s for options, like Pandoc', (text, rows, skipped) => {
        const pasted = parsePastedArguments(text, BUNDLED_CATALOG);

        expect(pasted.rows.map(({ key, value }) => [key, value])).toEqual(rows);
        expect(pasted).toMatchObject({ unknown: [], skipped });
    });

    it('take what follows the end of the options for files', () => {
        expect(parsePastedArguments('pandoc a.md --toc -- -weird.md --css', BUNDLED_CATALOG)).toEqual({
            rows: [{ key: '--toc', value: '' }], unknown: [], skipped: ['a.md', '-weird.md', '--css']
        });
    });

    it.each([
        ['pandoc -M \'title=John\'\\\'\'s notes\' --toc', 'title=John\'s notes'],
        ['pandoc -M "title=A \\"b\\" c" --toc', 'title=A "b" c'],
        ['pandoc -M "title=C:\\dir\\\\" --toc', 'title=C:\\dir\\'],
        ['pandoc -M "title=A ""b"" c" --toc', 'title=A "b" c'],
        // As the dialog writes it for the Command Prompt, where `^` takes the meaning of what follows it.
        ['pandoc -M ^"title=A \\^"b\\^" 100^% c^" --toc', 'title=A "b" 100% c'],
        ['pandoc -M "title=" --toc', 'title=']
    ])('read the quotes of %s', (text, value) => {
        expect(parsePastedArguments(text, BUNDLED_CATALOG).rows).toEqual([
            { key: '--metadata', value }, { key: '--toc', value: '' }
        ]);
    });

    it.each(['linux', 'windows'] as const)('are those of the command which the dialog writes for %s', os => {
        const values = ['title=John\'s notes', 'subtitle=A "b" c', 'author=It\'s "me"', 'x=a b', 'path=C:\\Users\\me\\a.docx'];
        const draft = createDraft(values.map(value => ['--metadata', value]));
        draft.optionRows.push({ key: '--css', value: 'my style.css' }, { key: '--toc', value: '' });
        const profile = compileProfileDraft(draft, BUNDLED_CATALOG);
        const command = buildCommandLine({ ...profile, withoutPluginSyntax: true } as ExportProfile, VARIABLES, { os });

        expect(parsePastedArguments(command, BUNDLED_CATALOG).rows).toEqual(draft.optionRows.slice(4));
    });

    describe('with what the export has anyway', () => {
        const pandocPresets = DEFAULT_EXPORT_PROFILES.filter(({ type }) => type === 'pandoc');
        const commandOf = (draft: ProfileDraft, os: 'linux' | 'windows') =>
            buildCommandLine(compileProfileDraft(draft, BUNDLED_CATALOG), VARIABLES, { os });

        it.each(pandocPresets.map(({ id }) => [id]))('set nothing if the command of the preset %s is pasted into it', id => {
            const draft = createProfileDraft(pandocPresets.find(preset => preset.id === id)!, BUNDLED_CATALOG);

            for (const os of ['linux', 'windows'] as const) {
                const command = commandOf(draft, os);
                expect(parsePastedArguments(command, BUNDLED_CATALOG, { draft, command }).rows).toEqual([]);
            }
        });

        it('set only what is new', () => {
            const draft = createDraft([['--metadata', 'title=${currentFileName}'], ['--toc-depth', '2']]);
            const command = commandOf(draft, 'linux');
            const pasted = `${command} --toc --toc-depth=3 --metadata title=\${currentFileName} --sparkle`;

            expect(parsePastedArguments(pasted, BUNDLED_CATALOG, { draft, command })).toMatchObject({
                rows: [{ key: '--toc', value: '' }, { key: '--toc-depth', value: '3' }, { key: '--sparkle', value: '' }],
                unknown: [{ key: '--sparkle', value: '' }]
            });
        });
    });

    it('replace values which can only be there once', () => {
        const draft = createDraft([['--toc-depth', '3'], ['-V', 'fontsize=10pt'], ['-c', 'a.css']]);
        const { rows } = parsePastedArguments('--toc-depth 2 -V fontsize=12pt --css b.css', BUNDLED_CATALOG);

        addPastedRows(draft, rows, listOptionEntries(BUNDLED_CATALOG), BUNDLED_CATALOG);

        expect(draft.optionRows.slice(4)).toEqual([{ key: '-c', value: 'a.css' }, ...rows]);
    });
});
