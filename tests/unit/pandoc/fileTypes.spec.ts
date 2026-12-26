import { describe, expect, it } from '@jest/globals';

import { FILE_TYPES } from '../../../src/pandoc/core/export/fileTypes';
import { profileFileType, rememberProfile } from '../../../src/pandoc/core/export/profileChoice';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import type { ExportProfile } from '../../../src/pandoc/core/export/types';

describe('types of files', () => {
    it('have one built-in preset each', () => {
        const ids = DEFAULT_EXPORT_PROFILES.map(profileFileType).map(({ builtInId }) => builtInId);

        expect(ids).toEqual(DEFAULT_EXPORT_PROFILES.map(({ id }) => id));
        expect(FILE_TYPES.map(({ builtInId }) => builtInId).sort()).toEqual([...ids].sort());
    });

    it.each([
        ['docx+styles', undefined, 'word'],
        ['html5', undefined, 'web'],
        ['latex', undefined, 'latex'],
        ['latex', '${outputDir}/a.pdf', 'pdf'],
        ['beamer', undefined, 'pdf-slides'],
        ['gfm', undefined, 'markdown'],
        ['asciidoc', undefined, 'format-asciidoc']
    ])('are found by the format %s and the file %s', (to, outputPath, id) => {
        expect(profileFileType(profileFor(to, outputPath)).id).toBe(id);
    });

    it('has a type for commands of the user', () => {
        const profile: ExportProfile = {
            id: 'x', name: 'X', type: 'custom', extension: '.docx', commandTemplate: 'x'
        };

        expect(profileFileType(profile)).toMatchObject({ id: 'custom', tile: 'more', controls: [] });
    });

    it('remember the last preset of each type, and the last kind of slides', () => {
        const settings = normalizePandocExportSettings();
        for (const to of ['docx', 'revealjs', 'pdf']) rememberProfile(settings, { ...profileFor(to), id: `my-${to}` });

        expect(settings.lastExportProfileId).toBe('my-pdf');
        expect(settings.lastProfileIds)
            .toEqual({ word: 'my-docx', 'web-slides': 'my-revealjs', slides: 'web-slides', pdf: 'my-pdf' });
        expect(normalizePandocExportSettings(settings).lastProfileIds).toEqual(settings.lastProfileIds);
    });
});

function profileFor(to: string, outputPath?: string): ExportProfile {
    return { id: 'x', name: 'X', type: 'pandoc', to, extension: '.x', outputPath };
}
