import { describe, expect, it } from '@jest/globals';

import { buildCommandLine } from '../../../src/pandoc/core/args/commandLine';
import type { PandocExportProfile } from '../../../src/pandoc/core/export/types';
import { VARIABLES } from './draftFixture';

const PROFILE: PandocExportProfile = {
    id: 'docx',
    name: 'DOCX',
    type: 'pandoc',
    from: 'html',
    to: 'docx',
    extension: '.docx'
};

describe('buildCommandLine', () => {
    it('shows the resolved arguments', () => {
        expect(buildCommandLine({ ...PROFILE, resourcePaths: ['${currentDir}'] }, VARIABLES, { os: 'linux' }))
            .toBe('pandoc /vault/note.md -f html -t docx -o /exports/note.html --resource-path /vault');
    });

    it.each([
        ['title=My note', `'title=My note'`],
        [`it's`, `'it'\\''s'`],
        ['a&b;c', `'a&b;c'`],
        ['*.csv', `'*.csv'`]
    ])('quotes %j for a POSIX shell', (arg, quoted) => {
        expect(lastToken(arg, 'linux')).toBe(quoted);
    });

    it.each([
        ['C:\\Notes\\note.md', 'C:\\Notes\\note.md'],
        ['C:\\My Notes\\note.md', '"C:\\My Notes\\note.md"'],
        ['C:\\Images;D:\\Shared', '"C:\\Images;D:\\Shared"']
    ])('quotes %j for Windows', (arg, quoted) => {
        expect(lastToken(arg, 'windows')).toBe(quoted);
    });

    it('does not hide an empty argument', () => {
        expect(buildCommandLine({ ...PROFILE, to: '' }, VARIABLES, { os: 'linux' })).toContain(`-t '' -o`);
        expect(buildCommandLine({ ...PROFILE, to: '' }, VARIABLES, { os: 'windows' })).toContain('-t "" -o');
    });

    it('shows the command of a custom profile', () => {
        expect(buildCommandLine({
            id: 'custom',
            name: 'Custom',
            type: 'custom',
            extension: '.txt',
            commandTemplate: 'cat "${currentPath}" > out.txt'
        }, VARIABLES, { os: 'linux' })).toBe('cat "/vault/note.md" > out.txt');
    });
});

function lastToken(arg: string, os: 'linux' | 'windows'): string {
    const line = buildCommandLine({ ...PROFILE, extraArgs: ['--marker', arg] }, VARIABLES, { os });
    return line.slice(line.indexOf('--marker ') + '--marker '.length);
}
