import { describe, expect, it } from '@jest/globals';

import { describeErrors, validateProfileDraft, validateProfileDraftNames } from '../../../src/pandoc/core/validation';
import type { ProfileDraft } from '../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from './catalogFixture';
import { createDraft, VARIABLES } from './draftFixture';

describe('validation of a preset', () => {
    it('accepts a complete preset', () => {
        expect(validate(createDraft([['--toc'], ['--columns', '72'], ['--resource-path', '${currentDir}']]))).toEqual([]);
    });

    it.each([
        ['--columns', 'wide', 'error', 'Enter a whole number for --columns.'],
        ['--columns', '1,4', 'error', 'Enter a whole number for --columns.'],
        ['--columns', '', 'error', 'Enter a value for --columns, or remove this option.'],
        ['--not-real', '', 'warning', 'Unknown Pandoc option "--not-real".'],
        ['--eol', 'windows', 'warning', '"windows" is not a known value for --eol.'],
        ['--data-dir', '${missingDir}', 'warning', '--data-dir contains unresolved template variable(s): missingDir.'],
        ['--from', 'html', 'warning',
            'Input format (-f/--from) is set more than once; Pandoc accepts this and the later value wins.'],
        ['--write', 'plain', 'warning',
            'Output format (-t/--to) is set more than once; Pandoc accepts this and the later value wins.'],
        ['--output', '/other.txt', 'warning',
            'Output file (-o/--output) is set more than once; Pandoc accepts this and the later value wins.']
    ])('reports %s %s', (key, value, severity, message) => {
        expect(validate(createDraft([[key, value]])))
            .toEqual([{ severity, message }]);
    });

    it.each([
        ['--number-offset', '1,4'],
        ['--number-offset', '2'],
        ['--syntax-highlighting', '${pluginDir}/theme.theme']
    ])('accepts %s %s', (key, value) => {
        expect(validate(createDraft([[key, value]]))).toEqual([]);
    });

    it('knows only the variables which it is told', () => {
        const draft = createDraft([['--data-dir', '${PEM_DIR}']]);

        expect(validate(draft)).toHaveLength(1);
        expect(validate(draft, [...Object.keys(VARIABLES), 'PEM_DIR'])).toEqual([]);
    });

    it('requires the rows which every preset has', () => {
        expect(validate({ ...createDraft(), optionRows: [] }).map(({ message }) => message)).toEqual([
            'Choose an output format.',
            'Choose the file to export.',
            'Add the option -f with the format of the note.',
            'Choose where to save the file.'
        ]);
    });

    it('says in plain words what is missing', () => {
        const draft = createDraft();
        for (const row of draft.optionRows) row.value = '';

        expect(describeErrors('Before the export:', [
            { severity: 'warning', message: 'Only a warning.' },
            ...validate(draft)
        ])).toBe([
            'Before the export:',
            '• Choose an output format.',
            '• Choose the file to export.',
            '• Choose where to save the file.'
        ].join('\n'));
        expect(describeErrors('Before the export:', [{ severity: 'warning', message: 'Only a warning.' }])).toBeUndefined();
    });

    it('reports a format which Pandoc does not have', () => {
        const draft = createDraft();
        draft.optionRows.find(({ key }) => key === '-t')!.value = 'html6+smart';

        expect(validate(draft)).toEqual([{
            severity: 'warning',
            message: '"html6+smart" is not in the installed Pandoc to format list.'
        }]);
    });

    it('requires a name which no other preset has', () => {
        const names = ['HTML', ' html ', ''];

        expect(validateProfileDraftNames(names.map(name => ({ ...createDraft(), name })))).toEqual([
            { severity: 'error', message: 'Another preset is already called "html". Choose another name.' },
            { severity: 'error', message: 'Give the preset a name.' }
        ]);
    });

    it('requires the command of a custom preset', () => {
        expect(validate({ ...createDraft(), type: 'custom' }))
            .toEqual([expect.objectContaining({ message: 'Enter the command to run.' })]);
    });
});

function validate(draft: ProfileDraft, variableNames = Object.keys(VARIABLES)) {
    return validateProfileDraft(draft, BUNDLED_CATALOG, variableNames);
}
