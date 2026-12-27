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
        ['--not-real', '', 'warning', 'Unknown Pandoc option “--not-real”.'],
        ['--eol', 'windows', 'warning', '“windows” is not a known value for --eol.'],
        ['--data-dir', '${missingDir}', 'warning', '--data-dir has variables which do not exist: missingDir.'],
        ['--from', 'html', 'warning',
            '“Read the note as” is there more than once. Pandoc uses the last one.'],
        ['--write', 'plain', 'warning',
            '“Write as” is there more than once. Pandoc uses the last one.'],
        ['--output', '/other.txt', 'warning',
            '“Save to” is there more than once. Pandoc uses the last one.']
    ])('reports %s %s', (key, value, severity, message) => {
        expect(validate(createDraft([[key, value]])))
            .toEqual([{ severity, message }]);
    });

    it.each([
        [[['-c', '']], ['Enter a value for -c, or remove this option.']],
        [[['--css', '']], ['Enter a value for --css, or remove this option.']],
        [[['-T', 'a'], ['--title-prefix', 'b']], ['--title-prefix is usually used only once.']],
        [[['--table-of-contents', 'maybe']], ['“maybe” is not a known value for --table-of-contents.']],
        [[['-H', '${missing}.tex']], ['-H has variables which do not exist: missing.']]
    ])('names the option as it is written in %j', (rows, messages) => {
        expect(validate(createDraft(rows as Array<[string, string]>)).map(({ message }) => message)).toEqual(messages);
    });

    it.each(['--metadata-file', '--defaults', '-d', '--typst-input', '--css'])('accepts %s several times', key => {
        expect(validate(createDraft([[key, 'a=1'], [key, 'b=2']]))).toEqual([]);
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
            'Choose a format in “Read the note as”.',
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
            message: 'Your Pandoc does not know the format “html6” in “Write as”.'
        }]);

        draft.optionRows.find(({ key }) => key === '-f')!.value = 'markdwon';
        expect(validate(draft)[0].message).toBe('Your Pandoc does not know the format “markdwon” in “Read the note as”.');
    });

    it.each(['/home/me/my-writer.lua', '${luaFilterDir}/writer.lua-smart'])('accepts %s, a writer in Lua', value => {
        const draft = createDraft();
        draft.optionRows.find(({ key }) => key === '-t')!.value = value;

        expect(validate(draft)).toEqual([]);
    });

    it('names the format with a variable which is not known', () => {
        const draft = createDraft();
        draft.optionRows.find(({ key }) => key === '-t')!.value = '${missing}';

        expect(validate(draft).map(({ message }) => message))
            .toEqual(['“Write as” has variables which do not exist: missing.']);
    });

    it('requires a name which no other preset has', () => {
        const names = ['HTML', ' html ', ''];

        expect(validateProfileDraftNames(names.map(name => ({ ...createDraft(), name })))).toEqual([
            { severity: 'error', message: 'Another preset is already called “html”. Choose another name.' },
            { severity: 'error', message: 'Give the preset a name.' }
        ]);
    });

    it('requires the command of a custom preset', () => {
        expect(validate({ ...createDraft(), type: 'custom' }))
            .toEqual([expect.objectContaining({ message: 'Enter the command to run.' })]);
    });

    it('warns about a command which is not allowed to run, as the export would fail', () => {
        const draft = { ...createDraft(), type: 'custom' as const, customCommandTemplate: 'tool ${currentPath}' };
        expect(validate(draft)).toEqual([
            { severity: 'warning', message: 'The command does not run until “Allow this command to run” is on.' }
        ]);
        expect(validate({ ...draft, customShell: true })).toEqual([]);
    });
});

function validate(draft: ProfileDraft, variableNames = Object.keys(VARIABLES)) {
    return validateProfileDraft(draft, BUNDLED_CATALOG, variableNames);
}
