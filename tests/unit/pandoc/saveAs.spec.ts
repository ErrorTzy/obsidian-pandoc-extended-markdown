import { describe, expect, it } from '@jest/globals';

import { resolveProfileOutputPath } from '../../../src/pandoc/core/args/profileArgs';
import { applySaveAs, cleanFileName, describeNameProblem, describeTarget } from '../../../src/pandoc/core/export/saveAs';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import type { ExportProfile, ExportVariables } from '../../../src/pandoc/core/export/types';
import { VARIABLES } from './draftFixture';

const PDF_FILE: ExportVariables = {
    ...VARIABLES,
    outputPath: '/new/Report.pdf', outputDir: '/new', outputFileName: 'Report',
    outputFileFullName: 'Report.pdf', outputExtension: '.pdf'
};

describe('the file of an export', () => {
    it.each([
        ['${outputDir}/${outputFileName}${outputExtension}', 'note', '.html', '/exports'],
        ['${outputPath}', 'note', '.html', '/exports'],
        ['${outputDir}/${outputFileName}.textbundle/text.md', 'note', '.textbundle', '/exports'],
        ['${currentDir}/build/final.html', 'final', '.html', '/vault/build'],
        ['../${currentFileName}-x.html', 'note-x', '.html', '/vault/..']
    ])('is shown for %s', (outputPath, name, extension, folder) => {
        expect(describeTarget(profileWith(outputPath), VARIABLES)).toEqual({ name, extension, folder });
    });

    it.each([
        ['${outputDir}/${outputFileName}${outputExtension}', '/new/Report.html'],
        ['${outputPath}', '/new/Report.pdf'],
        ['${outputDir}/${outputFileName}.textbundle/text.md', '/new/Report.textbundle/text.md'],
        ['${currentDir}/build/final.html', '/new/Report.html'],
        ['${outputDir}/out/draft-${outputFileName}.html', '/new/Report.html'],
        ['final', '/new/Report']
    ])('follows a name and a folder instead of %s', (outputPath, expected) => {
        const profile = applySaveAs(profileWith(outputPath), { name: 'Report', folder: '/new' });

        expect(resolveProfileOutputPath(profile, PDF_FILE)).toBe(expected);
    });

    it.each([
        ['/abs/exports/fixed.html', '/abs/exports/Report.html'],
        ['/fixed.html', '/Report.html'],
        ['/home/u/out/${outputFileName}.pdf', '/home/u/out/Report.pdf'],
        ['\\\\server\\share\\out\\fixed.html', '\\\\server\\share\\out\\Report.html'],
        ['C:\\out\\fixed.html', 'C:\\out\\Report.html'],
        ['out/fixed.html', '/vault/out/Report.html']
    ])('keeps the folder of %s as it is written, if only a name is chosen', (outputPath, expected) => {
        const profile = applySaveAs(profileWith(outputPath), { name: 'Report' });

        expect(resolveProfileOutputPath(profile, PDF_FILE)).toBe(expected);
    });

    it('keeps the rest of the template if only one of them is chosen', () => {
        const profile = profileWith('${currentDir}/build/draft-${outputFileName}.html');
        const resolve = (choice: { name?: string; folder?: string }) =>
            resolveProfileOutputPath(applySaveAs(profile, choice), PDF_FILE);

        expect(resolve({ name: 'Report' })).toBe('/vault/build/Report.html');
        expect(resolve({ folder: '/new' })).toBe('/new/draft-Report.html');
        expect(applySaveAs(profile, {})).toBe(profile);
    });

    it('is also changed in the extra arguments of built-in presets', () => {
        const slides = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'pdf-slides')!;
        const profile = applySaveAs(slides, { name: 'Report' });

        expect(resolveProfileOutputPath(profile, PDF_FILE)).toBe('/new/Report.pdf');
        expect(profile).toMatchObject({ extraArgs: ['-V', 'aspectratio=169'] });
    });

    it('has a name without the extension which the user types', () => {
        expect(cleanFileName(' Report.PDF ', '.pdf')).toBe('Report');
        expect(cleanFileName('Version 1.2', '.pdf')).toBe('Version 1.2');
    });

    it('needs a name which the system allows', () => {
        expect(describeNameProblem('', { os: 'linux' })).toBe('Type a name for the file.');
        expect(describeNameProblem('a/b', { os: 'linux' })).toBe('The name of a file cannot contain /');
        expect(describeNameProblem('What?', { os: 'linux' })).toBeUndefined();
        expect(describeNameProblem('What?', { os: 'windows' })).toBe('The name of a file cannot contain ?');
        expect(describeNameProblem('..', { os: 'mac' })).toBe('Type another name for the file.');
    });
});

function profileWith(outputPath: string): ExportProfile {
    return { id: 'x', name: 'X', type: 'pandoc', to: 'html', extension: '.html', outputPath };
}
