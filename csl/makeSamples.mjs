// Makes the samples of the styles in this folder with the installed Pandoc: node csl/makeSamples.mjs
// Needs Node 22.18 or newer, which can import TypeScript.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStyleSample, sampleArgs, SAMPLE_NOTES } from '../src/pandoc/core/citations/styleSample.ts';

const styleDir = fileURLToPath(new URL('.', import.meta.url));
const outputPath = join(styleDir, '../src/pandoc/metadata/style-samples.json');
const tempDir = mkdtempSync(join(tmpdir(), 'csl-samples-'));

try {
    const makeSample = (language, stylePath) => {
        const notePath = join(tempDir, `${language}.md`);
        writeFileSync(notePath, SAMPLE_NOTES[language]);
        return readStyleSample(execFileSync('pandoc', sampleArgs(notePath, stylePath), { encoding: 'utf8' }));
    };

    const files = readdirSync(styleDir).filter(file => file.endsWith('.csl'));
    // The first one is the style which Pandoc has itself.
    const styles = [['chicago-author-date'], ...files.map(file => [file.slice(0, -4), join(styleDir, file)])];
    const lines = styles.map(([id, path]) =>
        `    ${JSON.stringify(id)}: ${JSON.stringify({ en: makeSample('en', path), zh: makeSample('zh', path) })}`);
    writeFileSync(outputPath, `{\n${lines.join(',\n')}\n}\n`);
} finally {
    rmSync(tempDir, { recursive: true });
}
