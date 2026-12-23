import { execFileSync } from 'child_process';

import {
    describeHtmlTables,
    describeParsedTables,
    openTable,
    readPandocTableCases,
    replaceTableLines
} from '../../fixtures/pandocTables';

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { timeout: 3000, killSignal: 'SIGKILL' });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return false;
        }
        throw error;
    }
}

function convertWithPandoc(markdown: string): string {
    return execFileSync('pandoc', ['-f', 'markdown', '-t', 'html', '--wrap=preserve'], {
        input: markdown,
        encoding: 'utf8',
        timeout: 8000,
        killSignal: 'SIGKILL'
    });
}

// Pandoc is an optional development oracle, never a runtime dependency.
const oracleDescribe = hasPandoc() ? describe : describe.skip;

oracleDescribe('tables against installed Pandoc', () => {
    it.each(readPandocTableCases())('$name', ({ markdown }) => {
        expect(describeParsedTables(markdown))
            .toEqual(describeHtmlTables(convertWithPandoc(markdown)));
    });

    it.each(readPandocTableCases().filter(({ html }) => html.includes('<td')))(
        'reads an edited cell of "$name" as intended',
        ({ markdown }) => {
            const { editor, map } = openTable(markdown);
            const index = Math.floor(editor.cells.length / 2);
            const lines = editor.write(index, 'an edited cell with several words | and a pipe');
            const edited = replaceTableLines(markdown, map, lines ?? []);

            expect(lines).not.toBeNull();
            expect(describeParsedTables(edited))
                .toEqual(describeHtmlTables(convertWithPandoc(edited)));
            expect(describeParsedTables(edited)[0]).toContain('aneditedcellwithseveralwords');
        }
    );
});
