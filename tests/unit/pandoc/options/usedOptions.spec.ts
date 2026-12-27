import { describe, expect, it } from '@jest/globals';

import { buildPandocProfileArgs } from '../../../../src/pandoc/core/args/profileArgs';
import {
    hasRemovedRows, listPlannedRows, presetRows, removePlannedRow, removePresetRows, restoreRemovedRows
} from '../../../../src/pandoc/core/options/usedOptions';
import { compileProfileDraft, createProfileDraft } from '../../../../src/pandoc/core/profileDraft';
import { DEFAULT_EXPORT_PROFILES } from '../../../../src/pandoc/core/settings/defaultProfiles';
import type { PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import type { ProfileDraft } from '../../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { createDraft, VARIABLES } from '../draftFixture';

const FORMAT = { args: ['--mathml', '--lua-filter', '${luaFilterDir}/SlideTables.lua'], drawsMath: true };

describe('the options of a command', () => {
    it('are those of the preset, also those which all presets have', () => {
        const draft = createProfileDraft(DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'html')!, BUNDLED_CATALOG);

        expect(presetRows(draft, BUNDLED_CATALOG).map(({ key }) => key)).toEqual([
            '-s', '--resource-path', '--resource-path', '--resource-path', '--resource-path', '-L', '-L',
            '--embed-resources', '--metadata'
        ]);
        expect(listPlannedRows(draft, BUNDLED_CATALOG, {})).toEqual([]);
    });

    it('are also those which the export adds for the note', () => {
        const pdf = { args: ['--pdf-engine=xelatex', '-V', 'mainfont=Noto Serif'], fonts: [] };
        const rows = listPlannedRows(createDraft(), BUNDLED_CATALOG, { format: FORMAT, pdf });

        expect(rows.map(({ row, canRemove }) => [row.key, row.value, canRemove])).toEqual([
            ['-L', '${luaFilterDir}/FencedDivExtendedSyntax.lua', true],
            ['-L', '${luaFilterDir}/CustomLabelList.lua', true],
            ['--mathml', '', true],
            ['--lua-filter', '${luaFilterDir}/SlideTables.lua', true],
            ['--pdf-engine', 'xelatex', false],
            ['-V', 'mainfont=Noto Serif', false]
        ]);
    });

    it('stay away after they were removed, also in a saved preset, until the user wants them back', () => {
        const draft = createDraft();
        const planned = () => listPlannedRows(draft, BUNDLED_CATALOG, { format: FORMAT });
        removePlannedRow(draft, BUNDLED_CATALOG, planned().find(({ id }) => id === '--mathml')!);
        expect(planned().map(({ id }) => id)).not.toContain('--mathml');
        const saved = createProfileDraft(compileProfileDraft(draft, BUNDLED_CATALOG), BUNDLED_CATALOG);
        expect(saved.withoutArgs).toEqual(['--mathml']);
        expect(hasRemovedRows(saved)).toBe(true);

        restoreRemovedRows(draft);
        expect(planned().map(({ id }) => id)).toContain('--mathml');
        expect(hasRemovedRows(draft)).toBe(false);
    });

    it('keep the other filter of the plugin, whether the preset names it or not', () => {
        const added = createDraft();
        removePlannedRow(added, BUNDLED_CATALOG, listPlannedRows(added, BUNDLED_CATALOG, {})[0]);
        const named = createProfileDraft(DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'html')!, BUNDLED_CATALOG);
        removePresetRows(named, BUNDLED_CATALOG, named.optionRows.filter(({ value }) => value.includes('FencedDiv')));

        for (const draft of [added, named]) {
            const args = argsOf(draft).join(' ');
            expect(args).toContain('CustomLabelReader.lua');
            expect(args).toContain('CustomLabelList.lua');
            expect(args).not.toContain('FencedDiv');
        }
    });
});

describe('Lua filters next to other filters', () => {
    it('stay after them where the user has put them', () => {
        const args = argsOf(createDraft([['--citeproc'], ['-L', 'after.lua']]));

        expect(args.slice(args.indexOf('--citeproc'))).toEqual(['--citeproc', '-L', 'after.lua']);
    });

    it('are before them if they are those of the plugin, also when the preset names them', () => {
        const draft = createDraft([['--citeproc'], ['-L', 'after.lua']]);
        removePlannedRow(draft, BUNDLED_CATALOG, listPlannedRows(draft, BUNDLED_CATALOG, {})[0]);

        const args = argsOf(draft);
        expect(args.indexOf('/plugin/lua_filter/CustomLabelList.lua')).toBeGreaterThan(0);
        expect(args.indexOf('/plugin/lua_filter/CustomLabelList.lua')).toBeLessThan(args.indexOf('--citeproc'));
        expect(listPlannedRows(draft, BUNDLED_CATALOG, {})).toEqual([]);
    });

    it('are not added again if the preset names one of the plugin after another filter', () => {
        const draft = createDraft([['--citeproc'], ['-L', '${luaFilterDir}/CustomLabelList.lua']]);

        expect(listPlannedRows(draft, BUNDLED_CATALOG, {}).map(({ row }) => row.value))
            .toEqual(['${luaFilterDir}/FencedDivExtendedSyntax.lua']);
    });
});

describe('options which the export needs', () => {
    it('are known by what they are, however a plan writes them', () => {
        const pdf = { args: ['--pdf-engine', 'xelatex', '--variable', 'mainfont=Noto Serif'], fonts: [] };
        const format = { args: ['--variable', 'revealjs-url=reveal.js'], drawsMath: false };
        const rows = listPlannedRows(createDraft(), BUNDLED_CATALOG, { format, pdf }).slice(2);

        expect(rows.map(({ id, canRemove }) => [id, canRemove])).toEqual([
            ['--variable revealjs-url=reveal.js', true],
            ['--pdf-engine xelatex', false],
            ['--variable mainfont=Noto Serif', false]
        ]);
    });
});

function argsOf(draft: ProfileDraft): string[] {
    const profile = compileProfileDraft(draft, BUNDLED_CATALOG) as PandocExportProfile;
    return buildPandocProfileArgs({ profile, variables: VARIABLES });
}
