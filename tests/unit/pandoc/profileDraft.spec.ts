import { describe, expect, it } from '@jest/globals';

import { buildPandocProfileArgs, outputPathTemplate } from '../../../src/pandoc/core/args/profileArgs';
import { parsePandocHelp } from '../../../src/pandoc/core/catalog/helpOptions';
import { compileProfileDraft, createProfileDraft } from '../../../src/pandoc/core/profileDraft';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';
import type { ProfileDraft } from '../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from './catalogFixture';
import { createDraft, VARIABLES } from './draftFixture';

describe('drafts of profiles', () => {
    it('shows the options of a built-in profile as rows', () => {
        const profile = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'docx')!;

        const rows = createProfileDraft(profile, BUNDLED_CATALOG).optionRows.map(({ key, value }) => [key, value]);

        expect(rows).toEqual(expect.arrayContaining([
            ['input file', '${currentPath}'],
            ['-f', '${fromFormat}'],
            ['-t', 'docx'],
            ['-o', '${outputDir}/${outputFileName}${outputExtension}']
        ]));
        expect(rows.map(([key]) => key)).toEqual(expect.arrayContaining(['--resource-path', '-L']));
        expect(rows.map(([key]) => key)).not.toContain('-s');
    });

    it.each(DEFAULT_EXPORT_PROFILES.map(({ name }) => name))('keeps the arguments of %s', name => {
        const profile = DEFAULT_EXPORT_PROFILES.find(item => item.name === name)!;
        const compiled = compileProfileDraft(createProfileDraft(profile, BUNDLED_CATALOG), BUNDLED_CATALOG);

        expect(profileArgs(compiled).sort()).toEqual(profileArgs(profile).sort());
    });

    it.each([
        [['-o', 'last.html']],
        [['--output', 'last.html']],
        [['--output=last.html']],
        [['-olast.html']],
        [['-o', 'first.html', '--toc', '-o', 'last.html']]
    ])('shows the output file which Pandoc would write for %j', extraArgs => {
        const profile: ExportProfile = {
            id: 'a', name: 'A', type: 'pandoc', extension: '.html', to: 'html', outputPath: 'path.html', extraArgs
        };
        const draft = createProfileDraft(profile, BUNDLED_CATALOG);

        expect(outputPathTemplate(profile)).toBe('last.html');
        expect(draft.optionRows.filter(({ value }) => value.includes('.html'))).toEqual([
            { key: '-o', value: 'last.html' }
        ]);
        expect(profileArgs(compileProfileDraft(draft, BUNDLED_CATALOG))).toEqual(profileArgs(profile));
    });

    it('makes a fragment of a profile which does not say more, like Pandoc', () => {
        const profile: ExportProfile = { id: 'a', name: 'A', type: 'pandoc', extension: '.html', to: 'html' };
        const compiled = compileProfileDraft(createProfileDraft(profile, BUNDLED_CATALOG), BUNDLED_CATALOG);

        expect(buildPandocProfileArgs({ profile, variables: VARIABLES })).not.toContain('--standalone');
        expect(compiled).toMatchObject({ standalone: false });
    });

    it('reads both ways to write a metadata value', () => {
        expect(compileProfileDraft(createDraft([
            ['--metadata', 'title:My note'],
            ['-M', 'author=Jane']
        ]), BUNDLED_CATALOG)).toMatchObject({ metadata: { title: 'My note', author: 'Jane' } });
    });

    it('keeps metadata rows which are not one value for one key', () => {
        const kept = ['author=A', 'author=B', 'draft', 'subtitle='];
        const compiled = compileProfileDraft(createDraft([...kept, ''].map(value => ['-M', value])), BUNDLED_CATALOG);

        expect(metadataArgs(createProfileDraft(compiled, BUNDLED_CATALOG))).toEqual(kept);
        expect(createProfileDraft(compiled, BUNDLED_CATALOG).optionRows.filter(row => row.key === '-M').map(row => row.value))
            .toEqual(kept);
    });

    it('writes long options with an equals sign', () => {
        const args = draftArgs(createDraft([
            ['--preserve-tabs', 'false'],
            ['-H', 'header.html'],
            ['--include-in-header', 'header-url']
        ]));

        expect(args).toEqual(expect.arrayContaining([
            '--preserve-tabs=false', '-H', 'header.html', '--include-in-header=header-url'
        ]));
        expect(args).not.toContain('false');
    });
});

describe('a stored profile as a draft and back', () => {
    const stored = (extraArgs: string[]): ExportProfile =>
        ({ id: 'a', name: 'A', type: 'pandoc', extension: '.html', to: 'html', from: 'gfm', extraArgs });
    const draftOf = (extraArgs: string[]) => createProfileDraft(stored(extraArgs), BUNDLED_CATALOG);
    const rowsOf = (extraArgs: string[]) => draftOf(extraArgs).optionRows.slice(4).map(({ key, value }) => [key, value]);
    const compiled = (extraArgs: string[]) => compileProfileDraft(draftOf(extraArgs), BUNDLED_CATALOG);

    it.each([
        ['a second input file after a switch', ['--citeproc', 'metadata.yaml']],
        ['a file after an option which this Pandoc does not know', ['--future-flag', 'b.md']],
        ['an unknown option with a value', ['--future-option=value', '--future-empty=', '-Z', 'value', '-x=1']],
        ['an empty value', ['--css=', '--toc']],
        ['a value which starts with a hyphen', ['--pdf-engine-opt=-shell-escape', '-V', 'x=-1']],
        ['files after the end of the options', ['--toc', '--', '-weird.md', 'b.md']],
        ['a switch which is off', ['--toc=false', '--number-sections=false']],
        ['Lua filters after other filters', [
            '--filter=pandoc-crossref', '-L', 'my.lua', '--citeproc', '--lua-filter=after.lua'
        ]]
    ])('keeps %s', (_name, extraArgs) => {
        expect(profileArgs(compiled(extraArgs))).toEqual(profileArgs(stored(extraArgs)));
    });

    it.each([
        [['-Vlang=de'], [['-V', 'lang=de']], ['-V', 'lang=de']],
        [['--shift-heading-level-by', '-1'], [['--shift-heading-level-by', '-1']], ['--shift-heading-level-by=-1']],
        [['--pdf-engine-opt', '-shell-escape'], [['--pdf-engine-opt', '-shell-escape']], ['--pdf-engine-opt=-shell-escape']],
        [['-NVlang=de', '--toc'], [['-N', ''], ['-V', 'lang=de'], ['--toc', '']], ['-N', '-V', 'lang=de', '--toc']],
        // Pandoc reads `-Nfalse` as a switch which is off, but not within other letters.
        [['-Nfalse'], [['--number-sections', 'false']], ['--number-sections=false']],
        [['-Nifalse'], [['-N', ''], ['-i', ''], ['-f', 'alse']], ['-N', '-i']],
        [['--css', 'a.css', '-c', 'b.css'], [['--css', 'a.css'], ['-c', 'b.css']], ['--css=a.css', '-c', 'b.css']]
    ])('reads %j like Pandoc', (extraArgs, rows, written) => {
        expect(rowsOf(extraArgs)).toEqual(rows);
        expect(compiled(extraArgs)).toMatchObject({ extraArgs: written });
    });

    it('keeps a short switch which is off, if Pandoc lists it so', () => {
        const options = [...BUNDLED_CATALOG.options.filter(({ key }) => !['-N', '--number-sections'].includes(key)),
            ...parsePandocHelp('  -N[true|false]  --number-sections[=true|false]')];
        const catalog = { ...BUNDLED_CATALOG, options };
        const draft = createProfileDraft(stored(['-Nfalse']), catalog);

        expect(draft.optionRows.slice(4)).toEqual([{ key: '-N', value: 'false' }]);
        expect(compileProfileDraft(draft, catalog)).toMatchObject({ extraArgs: ['-Nfalse'] });
    });

    it('reads the options which are not in a row of their own', () => {
        expect(compiled(['-sN', '-L', 'a.lua'])).toMatchObject({ standalone: true, luaFilters: ['a.lua'], extraArgs: ['-N'] });
    });

    it('does not take the next argument for the value of an option which has none', () => {
        expect(rowsOf(['--citeproc', 'metadata.yaml', '--mathjax', 'b.md'])).toEqual([
            ['--citeproc', ''], ['metadata.yaml', ''], ['--mathjax', ''], ['b.md', '']
        ]);
    });
});

function profileArgs(profile: ExportProfile): string[] {
    if (profile.type !== 'pandoc') return [];

    const outputPath = `/exports/note${profile.extension}`;
    return buildPandocProfileArgs({ profile, variables: { ...VARIABLES, outputPath } });
}

function draftArgs(draft: ProfileDraft): string[] {
    return profileArgs(compileProfileDraft(draft, BUNDLED_CATALOG));
}

function metadataArgs(draft: ProfileDraft): string[] {
    const args = draftArgs(draft);
    return args.filter((_, index) => ['-M', '--metadata'].includes(args[index - 1]));
}
