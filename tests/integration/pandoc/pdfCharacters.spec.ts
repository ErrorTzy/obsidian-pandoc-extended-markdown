/**
 * @jest-environment node
 */
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { readFontFile } from '../../../src/pandoc/core/pdf/fontFile';
import { PdfFontLibrary } from '../../../src/pandoc/core/pdf/fontLibrary';
import { applyPdfPlan, planPdf } from '../../../src/pandoc/core/pdf/pdfPlan';
import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import type { ExportVariables, PandocExportProfile } from '../../../src/pandoc/core/export/types';
import type { LatexEngine } from '../../../src/pandoc/core/pdf/pdfOptions';

const FONTS = [
    'Noto Serif CJK SC', 'DejaVu Serif', 'DejaVu Sans Mono', 'Liberation Mono', 'Liberation Serif', 'Noto Color Emoji',
    'Noto Sans Thai', 'STIX Two Math'
];
const hasAll = ['pandoc', 'xelatex', 'lualatex', 'fc-list'].every(name => spawnSync('which', [name]).status === 0) &&
    FONTS.every(family => findFontFile(family) !== '');
const eachWithLatex = hasAll ? it.each : it.skip.each;
const BOTH: LatexEngine[] = ['xelatex', 'lualatex'];

const NOTES: Array<[name: string, text: string, fonts: Record<string, string>, engines?: LatexEngine[]]> = [
    ['text', 'Привет 中文 ← and é', { mainfont: 'Noto Sans Thai', CJKmainfont: 'DejaVu Serif' }, ['xelatex']],
    ['emoji', 'Text 😀 and `😀`', {}],
    ['code in the font of the user', 'Text `a ← ✓ é Ж` and\n\n```js\nbox ─ ⟶ 1\n```', { monofont: 'Liberation Mono' }],
    ['code in the font of the plugin', 'Text `код ✓ ─` 5', {}],
    ['code with Chinese', 'Text `中文 code`', { monofont: 'DejaVu Sans Mono' }],
    ['usual formulas', '$x² + \\alpha \\le \\sum_i ½ ∈ ℝ, α ⟶ y′$ and $$\\oint \\Gamma \\hbar$$', {}],
    ['words in formulas', '$скорость = é ß 速度$', {}],
    ['words in texts of formulas', '$\\text{скорость} = \\text{速度 é}$', {}],
    ['symbols which formulas lack', '$5 ₽ + ☃$', {}],
    ['a complete font for formulas', '$\\alpha + ∮ ≤ x² ⟶ β$', { mathfont: 'STIX Two Math' }],
    ['a partial font for formulas', '$\\alpha + ∮ ≤ x² ⟶ β + \\oint$', { mathfont: 'DejaVu Serif' }],
    ['no font for formulas', '$\\alpha + ∮ ≤ x² ⟶ β + ☃$', { mathfont: 'Liberation Serif' }]
];

describe('the characters which a PDF lacks are known before the export', () => {
    let dir: string;

    beforeAll(() => {
        dir = mkdtempSync(join(tmpdir(), 'pandoc characters '));
    });

    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    eachWithLatex(NOTES.flatMap(([name, text, fonts, engines = BOTH]) =>
        engines.map(engine => [engine, name, text, fonts] as const)))('%s: %s', async (engine, _name, text, fonts) => {
        const plan = await createPlan(engine, text, fonts);
        const profile = applyPdfPlan(createProfile(engine), plan);
        const input = join(dir, 'note.md');
        writeFileSync(input, text);
        const args = [...profile.extraArgs!, ...Object.entries(fonts).flatMap(([key, value]) => ['-M', `${key}=${value}`])];
        const { status, stderr } = spawnSync('pandoc', [input, '-o', join(dir, `${engine}.pdf`), ...args, '--verbose'], {
            encoding: 'utf8', maxBuffer: 1e9
        });

        expect(status).toBe(0);
        const lost = Array.from(stderr.matchAll(/There is no (\S+)/g), ([, character]) => character);
        const foreseen = plan!.fonts.flatMap(({ missing }) => missing).map(code => String.fromCodePoint(code));
        // The plan cannot know how many pages there will be.
        const withoutDigits = (characters: string[]) =>
            [...new Set(characters)].filter(character => !/\d/.test(character)).sort();
        expect(withoutDigits(foreseen)).toEqual(withoutDigits(lost));

        const isRefused = stderr.includes('The first font loaded by unicode-math must be an');
        expect(plan!.fonts.some(({ isIgnored }) => isIgnored)).toBe(isRefused);
        expect(plan!.warning !== undefined).toBe(lost.length > 0 || isRefused);
    }, 60_000);
});

function createPlan(engine: LatexEngine, source: string, metadata: Record<string, string>) {
    const { system } = createPandocDependencies();
    const listFonts = async () => Object.values(metadata).map(family => ({
        family,
        readInfo: () => {
            const file = readFileSync(findFontFile(family));
            return readFontFile(async (offset, length) =>
                new DataView(file.buffer, file.byteOffset + offset, Math.min(length, file.length - offset)), '');
        }
    }));

    return planPdf({
        profile: createProfile(engine),
        variables: { outputPath: '/out/note.pdf', metadata } as unknown as ExportVariables,
        source,
        env: { PATH: process.env.PATH! },
        remembered: {}
    }, { system, library: new PdfFontLibrary(system, { listFonts }) });
}

function createProfile(engine: LatexEngine): PandocExportProfile {
    return {
        id: 'pdf', name: 'PDF', type: 'pandoc', to: 'pdf', extension: '.pdf', extraArgs: [`--pdf-engine=${engine}`]
    };
}

function findFontFile(family: string): string {
    const files = execFileSync('fc-list', [`${family}:weight=80:slant=0:width=100`, 'file'], { encoding: 'utf8' });
    return files.split('\n')[0].replace(/:\s*$/, '');
}
