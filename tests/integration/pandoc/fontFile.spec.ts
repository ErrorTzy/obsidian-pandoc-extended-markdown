/**
 * @jest-environment node
 */
import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';

import { hasCharacter, parseCharacterRanges } from '../../../src/pandoc/core/pdf/characterRanges';
import { readFontFile } from '../../../src/pandoc/core/pdf/fontFile';

const FONTS = ['DejaVu Serif', 'DejaVu Sans Mono', 'Noto Serif CJK SC', 'Noto Sans CJK KR'];

/** macOS and Windows have no fontconfig, so that the plugin reads the files itself there. */
describe('characters of installed fonts', () => {
    (hasFontconfig() ? it.each(FONTS) : it.skip.each(FONTS))('are those which fontconfig finds: %s', async family => {
        const [file, name, spacing, characters] = execFileSync('fc-match', [
            `${family}:style=Regular`, '-f', '%{file}\t%{postscriptname}\t%{spacing}\t%{charset}'
        ], { encoding: 'utf8' }).split('\t');
        const bytes = readFileSync(file);
        const read = async (offset: number, length: number) =>
            new DataView(Uint8Array.from(bytes.subarray(offset, offset + length)).buffer);

        const info = await readFontFile(read, name);

        const expected = parseCharacterRanges(characters);
        const missing = expected.filter(([start, end]) =>
            !hasCharacter(info!.characters, start) || !hasCharacter(info!.characters, end));
        expect(expected.length).toBeGreaterThan(50);
        expect(missing).toEqual([]);
        expect(info!.isMonospaced).toBe(spacing === '100');
    });
});

function hasFontconfig(): boolean {
    try {
        execFileSync('fc-match', ['--version'], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}
