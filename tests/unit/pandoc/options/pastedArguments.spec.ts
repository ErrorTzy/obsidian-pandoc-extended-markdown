import { describe, expect, it } from '@jest/globals';

import { listOptionEntries } from '../../../../src/pandoc/core/options/optionEntries';
import { addPastedRows, parsePastedArguments } from '../../../../src/pandoc/core/options/pastedArguments';
import { compileProfileDraft } from '../../../../src/pandoc/core/profileDraft';
import { BUNDLED_CATALOG } from '../catalogFixture';
import { createDraft } from '../draftFixture';

describe('pasted arguments', () => {
    it('are read like in a shell, without the files and formats', () => {
        const text = 'pandoc note.md -f markdown --to=pdf -o "my file.pdf" -s --toc --toc-depth=2 \\\n' +
            '-V geometry:margin=2cm -Vfontsize=11pt -M "title=A \'b\' c" --css \'my style.css\'';

        expect(parsePastedArguments(text, BUNDLED_CATALOG)).toEqual({
            rows: [
                { key: '--standalone', value: '' },
                { key: '--toc', value: '' },
                { key: '--toc-depth', value: '2' },
                { key: '--variable', value: 'geometry:margin=2cm' },
                { key: '--variable', value: 'fontsize=11pt' },
                { key: '--metadata', value: 'title=A \'b\' c' },
                { key: '--css', value: 'my style.css' }
            ],
            unknown: [],
            skipped: ['note.md', '--from', '--to', '--output']
        });
    });

    it('keeps what Pandoc does not know', () => {
        const sparkle = { key: '--sparkle', value: 'much' };

        expect(parsePastedArguments('--sparkle much --toc', BUNDLED_CATALOG)).toEqual({
            rows: [sparkle, { key: '--toc', value: '' }], unknown: [sparkle], skipped: []
        });
        // As the next argument, Pandoc could take the value for an input file.
        expect(compileProfileDraft(createDraft([['--sparkle', 'much']]), BUNDLED_CATALOG))
            .toMatchObject({ extraArgs: ['--sparkle=much'] });
    });

    it('keeps the backslashes of Windows', () => {
        expect(parsePastedArguments('--css=C:\\Styles\\a.css', BUNDLED_CATALOG).rows)
            .toEqual([{ key: '--css', value: 'C:\\Styles\\a.css' }]);
    });

    it('replace values which can only be there once', () => {
        const draft = createDraft([['--toc-depth', '3'], ['-V', 'fontsize=10pt'], ['-c', 'a.css']]);
        const { rows } = parsePastedArguments('--toc-depth 2 -V fontsize=12pt --css b.css', BUNDLED_CATALOG);

        addPastedRows(draft, rows, listOptionEntries(BUNDLED_CATALOG), BUNDLED_CATALOG);

        expect(draft.optionRows.slice(4)).toEqual([{ key: '-c', value: 'a.css' }, ...rows]);
    });
});
