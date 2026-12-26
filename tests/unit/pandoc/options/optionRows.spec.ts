import { describe, expect, it } from '@jest/globals';

import { fileTypeOf, isAlwaysComplete } from '../../../../src/pandoc/core/export/fileTypes';
import { listOptionEntries } from '../../../../src/pandoc/core/options/optionEntries';
import { describeRow, longOptionName, readNamedValue } from '../../../../src/pandoc/core/options/optionRows';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { createDraft } from '../draftFixture';

describe('rows of options', () => {
    it.each([
        ['-s', '--standalone'],
        ['--standalone=true', '--standalone'],
        ['--table-of-contents', '--toc'],
        ['--sparkle', '--sparkle']
    ])('have one name for all ways to write %s', (key, name) => {
        expect(longOptionName(BUNDLED_CATALOG, key)).toBe(name);
    });

    it.each([
        ['geometry=margin=2cm', 'geometry:margin', '2cm'],
        ['papersize:a4', 'papersize', 'a4'],
        ['colorlinks', 'colorlinks', 'true'],
        ['papersizes=a4', 'papersize', undefined]
    ])('read the variable in %s', (text, name, value) => {
        expect(readNamedValue(text, name)).toBe(value);
    });

    it('are described as in the command, with the values of variables', () => {
        const variables = { currentDir: '/my notes' } as never;
        const describe = (key: string, value: string) => describeRow({ key, value }, BUNDLED_CATALOG, variables);

        expect(describe('-N', '')).toBe('--number-sections');
        expect(describe('-V', 'papersize=a4')).toBe('--variable=papersize=a4');
        expect(describe('--css', '${currentDir}/a.css')).toBe('--css="/my notes/a.css"');
    });

    it('start with the options which most people need', () => {
        const names = listOptionEntries(BUNDLED_CATALOG)
            .filter(({ category, variable }) => category === 'document' && !variable)
            .map(({ name }) => name);

        expect(names.slice(0, 2)).toEqual(['Table of contents', 'Table of contents depth']);
    });
});

it.each([
    ['docx', '.docx', true],
    ['beamer', '.pdf', true],
    ['latex', '.pdf', true],
    ['latex', '.tex', false],
    ['html', '.html', false]
])('knows whether Pandoc always writes a complete %s file with %s', (to, extension, isComplete) => {
    expect(isAlwaysComplete(fileTypeOf({ id: 'own', type: 'pandoc', to, extension }))).toBe(isComplete);
});
