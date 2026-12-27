import { describe, expect, it } from '@jest/globals';

import { findFileType } from '../../../../src/pandoc/core/export/fileTypes';
import { OPTION_INFO, isUsedFor } from '../../../../src/pandoc/core/options/optionInfo';
import {
    findEntry,
    findSimilarOption,
    listOptionEntries,
    readEntryValue,
    rowsOfEntry,
    searchEntries,
    switchOption
} from '../../../../src/pandoc/core/options/optionEntries';
import { longOptionName } from '../../../../src/pandoc/core/options/optionRows';
import type { PandocOptionCatalog } from '../../../../src/pandoc/core/types';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { createDraft } from '../draftFixture';

const ENTRIES = listOptionEntries(BUNDLED_CATALOG);
const PDF = findFileType('pdf')!;

describe('options with readable names', () => {
    it('has a name for each option of Pandoc 3.14, and none for others', () => {
        const options = [...new Set(BUNDLED_CATALOG.options.map(({ key }) => longOptionName(BUNDLED_CATALOG, key)))];

        expect(Object.keys(OPTION_INFO).sort()).toEqual(options.sort());
        expect(ENTRIES.filter(({ variable }) => !variable)).toHaveLength(options.length - 3);
        expect(new Set(ENTRIES.map(({ id }) => id)).size).toBe(ENTRIES.length);
        expect(new Set(ENTRIES.map(({ name }) => name)).size).toBe(ENTRIES.length);
    });

    it('falls back to the flag and the text of the manual for an option of a newer Pandoc', () => {
        const option = { key: '--sparkle', aliases: [], name: 'sparkle', description: 'Adds glitter.', valueKind: 'none' as const };
        const catalog: PandocOptionCatalog = { ...BUNDLED_CATALOG, options: [...BUNDLED_CATALOG.options, option] };

        expect(listOptionEntries(catalog).find(({ id }) => id === '--sparkle')).toMatchObject({
            name: '--sparkle', description: 'Adds glitter.', category: 'advanced', isSwitch: true
        });
        expect(searchEntries(listOptionEntries(catalog), catalog, 'glitter', PDF).map(({ id }) => id)).toEqual(['--sparkle']);
    });

    it.each([
        ['-N', '', '--number-sections', ''],
        ['-V', 'linestretch=1.5', '--variable linestretch', '1.5'],
        ['-V', 'geometry=margin=2cm', '--variable geometry:margin', '2cm'],
        ['--variable', 'other:x', '--variable', 'other:x'],
        ['-M', 'lang=de', '--metadata lang', 'de'],
        ['--sparkle', '', undefined, undefined]
    ])('finds the entry of %s %s', (key, value, id, text) => {
        const row = { key, value };
        const entry = findEntry(ENTRIES, BUNDLED_CATALOG, row);

        expect(entry?.id).toBe(id);
        expect(entry && readEntryValue(entry, row)).toBe(text);
    });

    it('keeps the rows of known variables apart from those of others', () => {
        const draft = createDraft([['-V', 'papersize=a4'], ['--variable', 'x=1'], ['-V', 'y=2']]);
        const rowsOf = (id: string) => rowsOfEntry(draft, entryOf(id), ENTRIES, BUNDLED_CATALOG).map(({ value }) => value);

        expect(rowsOf('--variable')).toEqual(['x=1', 'y=2']);
        expect(rowsOf('--variable papersize')).toEqual(['papersize=a4']);
    });

    it('switches options, also one which is on without a row', () => {
        const draft = createDraft();
        const toggle = (id: string, isOn: boolean) => {
            const entry = entryOf(id);
            switchOption(draft, entry, rowsOfEntry(draft, entry, ENTRIES, BUNDLED_CATALOG), isOn);
            return draft.optionRows.slice(4);
        };

        expect(toggle('--toc', true)).toEqual([{ key: '--toc', value: '' }]);
        expect(toggle('--toc', false)).toEqual([]);
        expect(toggle('--epub-title-page', false)).toEqual([{ key: '--epub-title-page', value: 'false' }]);
        expect(toggle('--epub-title-page', true)).toEqual([]);
    });

    it('knows what an option is good for', () => {
        expect(isUsedFor(entryOf('--reference-doc').usedFor, PDF)).toBe(false);
        expect(isUsedFor(entryOf('--reference-doc').usedFor, findFileType('word')!)).toBe(true);
        expect(isUsedFor(entryOf('--wrap').usedFor, findFileType('markdown')!)).toBe(true);
        expect(isUsedFor(entryOf('--wrap').usedFor, findFileType('odt')!)).toBe(false);
        expect(isUsedFor(entryOf('--toc').usedFor, PDF)).toBe(true);
    });
});

describe('search over all options', () => {
    it.each([
        ['margin', '--variable geometry:margin'],
        ['line spacing', '--variable linestretch'],
        ['table of contents', '--toc'],
        ['cover', '--epub-cover-image'],
        ['page size', '--variable papersize'],
        ['--toc-d', '--toc-depth'],
        ['-N', '--number-sections'],
        ['--variable=papersize:a4', '--variable papersize'],
        ['zotero', '--bibliography'],
        ['tmplate', '--template'],
        ['single file', '--embed-resources']
    ])('finds “%s”', (query, id) => {
        const ids = searchEntries(ENTRIES, BUNDLED_CATALOG, query, PDF).map(entry => entry.id);

        expect(ids.slice(0, 3)).toContain(id);
    });

    it.each([
        ['font', '--variable mainfont'],
        ['font', '--variable'],
        ['font size', '--variable fontsize'],
        ['margins', '--variable geometry:margin'],
        ['margins', '--variable'],
        ['page size', '--variable'],
        ['landscape', '--variable classoption'],
        ['Word template', '--reference-doc'],
        ['Word style', '--reference-doc'],
        ['template for Word', '--reference-doc'],
        ['docx template', '--reference-doc'],
        ['citations', '--citeproc'],
        ['citation style', '--csl'],
        ['reference list', '--bibliography'],
        ['include image', '--embed-resources'],
        ['numbered heading', '--number-sections'],
        ['outline', '--toc'],
        ['outline', '--toc-depth']
    ])('knows what newcomers mean with “%s”', (query, id) => {
        const ids = searchEntries(ENTRIES, BUNDLED_CATALOG, query, PDF).map(entry => entry.id);

        expect(ids.slice(0, 4)).toContain(id);
    });

    it.each([['font'], ['font size'], ['margins']])('offers a style sheet for the %s of a web page', query => {
        const ids = searchEntries(ENTRIES, BUNDLED_CATALOG, query, findFileType('web')!).map(entry => entry.id);

        expect(ids.slice(0, 2)).toContain('--css');
    });

    it.each([
        ['css', '--css'],
        ['reference doc', '--reference-doc'],
        ['epub cover', '--epub-cover-image']
    ])('puts the option “%s” before those which only mention it in the manual, also if it is for another type of file', (query, id) => {
        expect(searchEntries(ENTRIES, BUNDLED_CATALOG, query, PDF)[0].id).toBe(id);
    });

    it('puts what few people need last, also if its name is what was typed', () => {
        const ids = searchEntries(ENTRIES, BUNDLED_CATALOG, 'self contained', PDF).map(entry => entry.id);

        expect(ids).toEqual(['--embed-resources', '--self-contained']);
    });

    it('finds nothing for nonsense', () => {
        expect(searchEntries(ENTRIES, BUNDLED_CATALOG, 'xyzzy', PDF)).toEqual([]);
        expect(searchEntries(ENTRIES, BUNDLED_CATALOG, '  ', PDF)).toEqual([]);
    });

    it.each([
        ['--tocdepth', '--toc-depth'],
        ['--refrence-doc', '--reference-doc'],
        ['--nonsense', undefined],
        ['-x', undefined]
    ])('takes %s for %s', (typed, option) => {
        expect(findSimilarOption(ENTRIES, typed)?.option).toBe(option);
    });
});

function entryOf(id: string) {
    return ENTRIES.find(entry => entry.id === id)!;
}
