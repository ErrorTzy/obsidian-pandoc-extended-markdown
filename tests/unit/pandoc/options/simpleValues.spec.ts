import { describe, expect, it } from '@jest/globals';

import { FILE_TYPES } from '../../../../src/pandoc/core/export/fileTypes';
import { SIMPLE_CONTROLS } from '../../../../src/pandoc/core/options/simpleControls';
import { canUseSimpleControl, readSimpleValue, writeSimpleValue } from '../../../../src/pandoc/core/options/simpleValues';
import { compileProfileDraft, createProfileDraft } from '../../../../src/pandoc/core/profileDraft';
import { DEFAULT_EXPORT_PROFILES } from '../../../../src/pandoc/core/settings/defaultProfiles';
import { validateProfileDraft } from '../../../../src/pandoc/core/validation';
import type { SimpleControlId } from '../../../../src/pandoc/core/options/simpleControls';
import type { ProfileDraft } from '../../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { createDraft, VARIABLES } from '../draftFixture';

const CONTROL_IDS = Object.keys(SIMPLE_CONTROLS) as SimpleControlId[];

describe('controls of the simple view', () => {
    it.each([
        ['toc', '--toc', '', 'on'],
        ['toc', '--table-of-contents', 'true', 'on'],
        ['toc', '--toc', 'false', 'off'],
        ['numbers', '-N', '', 'on'],
        ['oneFile', '--self-contained', '', 'on'],
        ['paper', '-V', 'papersize=a4', 'a4'],
        ['paper', '--variable', 'papersize:a4paper', 'a4'],
        ['margins', '-V', 'geometry:margin=1.5cm', 'narrow'],
        ['margins', '--variable', 'geometry=margin=2.5cm', 'medium'],
        ['textSize', '-V', 'fontsize=12pt', '12'],
        ['title', '-M', 'title=${currentFileName}', 'note'],
        ['title', '--metadata', 'title=', 'none'],
        ['newSlide', '--slide-level', '2', '2'],
        ['lines', '--wrap', 'preserve', 'preserve']
    ] as Array<[SimpleControlId, string, string, string]>)('%s reads %s %s as %s', (id, key, value, expected) => {
        expect(read(createDraft([[key, value]]), id)).toEqual({ kind: 'choice', id: expected });
    });

    it.each([
        ['paper', [['-V', 'papersize=b5']], 'b5'],
        ['margins', [['-V', 'geometry:left=3cm']], 'geometry:left=3cm'],
        ['margins', [['-V', 'geometry:margin=1.5cm,top=4cm']], 'geometry:margin=1.5cm,top=4cm'],
        ['margins', [['-V', 'margin-left=3cm']], 'margin-left=3cm'],
        ['margins', [['-V', 'geometry:margin=9mm']], '9mm'],
        ['textSize', [['-V', 'fontsize=14pt']], '14pt'],
        ['newSlide', [['--slide-level', '4']], '4'],
        ['styleSheet', [['--css', 'a.css'], ['-c', 'b.css']], 'a.css, b.css']
    ] as Array<[SimpleControlId, Array<[string, string]>, string]>)('%s shows %j as custom', (id, rows, text) => {
        expect(read(createDraft(rows), id)).toEqual({ kind: 'custom', text });
    });

    it('does not take other options of the page for margins', () => {
        const draft = createDraft([['-V', 'geometry:landscape'], ['-V', 'geometry:margin=1.5cm']]);

        expect(read(draft, 'margins')).toEqual({ kind: 'choice', id: 'narrow' });
        write(draft, 'margins', 'standard');
        expect(rowsAfterFiles(draft)).toEqual([['-V', 'geometry:landscape']]);
    });

    it.each(CONTROL_IDS)('%s reads each choice which it has written, and needs no row for the first state', id => {
        const { choices } = SIMPLE_CONTROLS[id];
        const draft = createDraft();
        const before = read(draft, id);

        for (const choice of [...choices, ...choices]) {
            write(draft, id, choice.id);
            expect(read(draft, id)).toEqual({ kind: 'choice', id: choice.id });
            expect(validateProfileDraft(draft, BUNDLED_CATALOG, Object.keys(VARIABLES))).toEqual([]);
        }
        if (before.kind !== 'choice') throw new Error('A new preset cannot have a custom value.');
        write(draft, id, before.id);
        expect(draft).toEqual(createDraft());
    });

    it('replaces something custom only when the user chooses something else', () => {
        const draft = createDraft([['-V', 'margin-left=3cm'], ['-V', 'margin-top=1cm'], ['-V', 'lang=de']]);
        read(draft, 'margins');
        expect(rowsAfterFiles(draft)).toHaveLength(3);

        write(draft, 'margins', 'narrow');

        expect(rowsAfterFiles(draft)).toEqual([['-V', 'lang=de'], ['--variable', 'geometry:margin=1.5cm']]);
    });

    it('takes a file, and keeps the document complete without the old name of an option', () => {
        const draft = createDraft([['--self-contained', '']]);
        writeSimpleValue(draft, SIMPLE_CONTROLS.styleSheet, { kind: 'file', path: '/a/b.css' }, BUNDLED_CATALOG);
        expect(read(draft, 'styleSheet')).toEqual({ kind: 'file', path: '/a/b.css' });

        write(draft, 'oneFile', 'off');

        expect(rowsAfterFiles(draft)).toEqual([['--css', '/a/b.css'], ['-s', '']]);
    });

    it('knows which controls need a complete document', () => {
        const canUseToc = (rows: Array<[string, string?]>, isAlwaysComplete = false) =>
            canUseSimpleControl(createDraft(rows), SIMPLE_CONTROLS.toc, BUNDLED_CATALOG, isAlwaysComplete);

        expect(canUseToc([])).toBe(false);
        expect(canUseToc([], true)).toBe(true);
        expect(canUseToc([['-s']])).toBe(true);
        expect(canUseToc([['--standalone', 'false']])).toBe(false);
        expect(canUseToc([['--embed-resources']])).toBe(true);
        // The manual says “Implies --standalone” for each of them.
        for (const option of ['--template', '-H', '--include-before-body', '-A', '--title-prefix']) {
            expect([option, canUseToc([[option, 'x']])]).toEqual([option, true]);
        }
        expect(canUseToc([['--css', 'x.css']])).toBe(false);
    });

    it('changes nothing but its own rows in the presets which come with the plugin', () => {
        for (const profile of DEFAULT_EXPORT_PROFILES) {
            const type = FILE_TYPES.find(({ builtInId }) => builtInId === profile.id)!;
            const draft = createProfileDraft(profile, BUNDLED_CATALOG);
            const before = JSON.stringify(draft);
            for (const id of type.controls) {
                const value = read(draft, id);
                expect(value.kind).toBe('choice');
                if (value.kind === 'choice') write(draft, id, value.id);
            }
            expect(JSON.stringify(draft)).toBe(before);
        }
    });

    it('writes options which Pandoc gets as its manual says', () => {
        const draft = createDraft();
        write(draft, 'title', 'note');
        write(draft, 'paper', 'a4');
        write(draft, 'media', 'on');

        expect(compileProfileDraft(draft, BUNDLED_CATALOG)).toMatchObject({
            metadata: { title: '${currentFileName}' },
            extraArgs: ['--variable=papersize=a4', '--extract-media=${outputDir}/${outputFileName}-media']
        });
    });

    it('still reads the folder of the output, which copied images were written to before', () => {
        expect(read(createDraft([['--extract-media', '${outputDir}']]), 'media')).toEqual({ kind: 'choice', id: 'on' });
    });
});

function read(draft: ProfileDraft, id: SimpleControlId) {
    return readSimpleValue(draft, SIMPLE_CONTROLS[id], BUNDLED_CATALOG);
}

function write(draft: ProfileDraft, id: SimpleControlId, choice: string): void {
    writeSimpleValue(draft, SIMPLE_CONTROLS[id], { kind: 'choice', id: choice }, BUNDLED_CATALOG);
}

function rowsAfterFiles({ optionRows }: ProfileDraft): string[][] {
    return optionRows.slice(4).map(({ key, value }) => [key, value]);
}
