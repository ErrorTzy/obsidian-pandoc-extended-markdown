import { describe, expect, it } from '@jest/globals';

import { buildPandocProfileArgs, outputPathTemplate } from '../../../src/pandoc/core/args/profileArgs';
import { compileProfileDraft, createProfileDraft } from '../../../src/pandoc/core/profileDraft';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';
import type { ProfileDraft } from '../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from './catalogFixture';
import { createDraft, VARIABLES } from './draftFixture';

describe('drafts of profiles', () => {
    it('shows the options of a built-in profile as rows', () => {
        const profile = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'docx')!;

        const rows = createProfileDraft(profile).optionRows.map(({ key, value }) => [key, value]);

        expect(rows).toEqual(expect.arrayContaining([
            ['input file', '${currentPath}'],
            ['-f', '${fromFormat}'],
            ['-t', 'docx'],
            ['-o', '${outputDir}/${currentFileName}${outputExtension}']
        ]));
        expect(rows.map(([key]) => key)).toEqual(expect.arrayContaining(['--resource-path', '-L']));
        expect(rows.map(([key]) => key)).not.toContain('-s');
    });

    it.each(DEFAULT_EXPORT_PROFILES.map(({ name }) => name))('keeps the arguments of %s', name => {
        const profile = DEFAULT_EXPORT_PROFILES.find(item => item.name === name)!;
        const compiled = compileProfileDraft(createProfileDraft(profile), BUNDLED_CATALOG);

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
        const draft = createProfileDraft(profile);

        expect(outputPathTemplate(profile)).toBe('last.html');
        expect(draft.optionRows.filter(({ value }) => value.includes('.html'))).toEqual([
            { key: '-o', value: 'last.html' }
        ]);
        expect(profileArgs(compileProfileDraft(draft, BUNDLED_CATALOG))).toEqual(profileArgs(profile));
    });

    it('makes a fragment of a profile which does not say more, like Pandoc', () => {
        const profile: ExportProfile = { id: 'a', name: 'A', type: 'pandoc', extension: '.html', to: 'html' };
        const compiled = compileProfileDraft(createProfileDraft(profile), BUNDLED_CATALOG);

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

        expect(metadataArgs(createProfileDraft(compiled))).toEqual(kept);
        expect(createProfileDraft(compiled).optionRows.filter(row => row.key === '-M').map(row => row.value))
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
