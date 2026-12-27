import { describe, expect, it } from '@jest/globals';

import {
    changeCitations,
    changeDraftCitations,
    readDraftStyle,
    setDraftStyle
} from '../../../../src/pandoc/core/citations/citationEdits';
import { bundledStyleValue, PANDOC_STYLE } from '../../../../src/pandoc/core/citations/styles';
import { compileProfileDraft, createProfileDraft } from '../../../../src/pandoc/core/profileDraft';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { plan } from './citationFixture';
import type { CitationChange } from '../../../../src/pandoc/core/citations/citationEdits';
import type { PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import type { PlanOptions } from './citationFixture';

const APA = bundledStyleValue('apa');
const BASE: PandocExportProfile = { id: 'x', name: 'X', type: 'pandoc', extension: '.docx', to: 'docx' };

describe('changes of citations', () => {
    async function change(change: CitationChange, options: PlanOptions = {}): Promise<PandocExportProfile> {
        const settings = { bibliography: '${vaultDir}/References.bib' };
        const draft = createProfileDraft({ ...BASE, ...options.profile }, BUNDLED_CATALOG);
        changeDraftCitations(draft, change, (await plan('@rudin', { settings, ...options }))!);
        return compileProfileDraft(draft, BUNDLED_CATALOG) as PandocExportProfile;
    }

    it('are options of the preset', async () => {
        expect((await change({ style: APA })).extraArgs).toEqual([`--csl=${APA}`]);
        expect((await change({ source: '/x y.bib' })).extraArgs).toEqual(['--bibliography=/x y.bib']);
        expect(await change({ isOn: false })).toMatchObject({ keepsCitations: true, extraArgs: [] });
    });

    it('replace each option which sets the same', async () => {
        const profile = { metadata: { csl: 'a.csl', title: 'T' }, extraArgs: ['--csl=b.csl', '--toc', '-M', 'csl=c.csl'] };
        expect(await change({ style: APA }, { profile }))
            .toMatchObject({ metadata: { title: 'T' }, extraArgs: ['--toc', `--csl=${APA}`] });
        expect(await change({ isOn: false }, { profile: { extraArgs: ['-C', '--toc'] } }))
            .toMatchObject({ keepsCitations: true, extraArgs: ['--toc'] });
    });

    it('leave out what would be used anyway', async () => {
        const profile = { extraArgs: ['--csl', APA, '--bibliography', 'x.bib'] };
        expect((await change({ style: PANDOC_STYLE, source: '${vaultDir}/References.bib' }, { profile })).extraArgs).toEqual([]);
        // But the note names another one here.
        expect((await change({ style: PANDOC_STYLE }, { metadata: { csl: 'x' } })).metadata).toEqual({ csl: 'false' });
    });

    it('switch citations on with an option only if needed', async () => {
        const profile = { keepsCitations: true as const };
        const on = await change({ isOn: true }, { profile });
        expect(on.keepsCitations).toBeUndefined();
        expect(on.extraArgs).toEqual([]);
        expect((await change({ isOn: true }, { settings: {} })).extraArgs).toEqual(['--citeproc']);
    });

    it('set the style of a preset without a note', () => {
        const draft = createProfileDraft({ ...BASE, metadata: { csl: 'a.csl' }, extraArgs: ['--csl', 'b.csl'] }, BUNDLED_CATALOG);
        expect(readDraftStyle(draft)).toBe('b.csl');
        setDraftStyle(draft, PANDOC_STYLE);
        expect(readDraftStyle(draft)).toBe(PANDOC_STYLE);
        expect(compileProfileDraft(draft, BUNDLED_CATALOG)).toMatchObject({ metadata: { csl: 'false' }, extraArgs: [] });
        setDraftStyle(draft, '');
        expect(readDraftStyle(draft)).toBeUndefined();
    });

    it('do the same to a copy of a stored preset', () => {
        const profile = { ...BASE, metadata: { bibliography: 'a.bib' }, extraArgs: ['--citeproc', '--csl', 'x', '--toc'] };
        expect(changeCitations(profile, { style: APA, source: '/b.bib' })).toEqual({
            ...profile, metadata: undefined, extraArgs: ['--citeproc', '--toc', '--bibliography', '/b.bib', '--csl', APA]
        });
        expect(changeCitations(profile, { isOn: false }))
            .toMatchObject({ keepsCitations: true, extraArgs: ['--csl', 'x', '--toc'] });
        expect(changeCitations(profile, { style: PANDOC_STYLE }))
            .toMatchObject({ extraArgs: ['--citeproc', '--toc', '-M', 'csl=false'] });
        expect(profile.extraArgs).toHaveLength(4);
    });
});
