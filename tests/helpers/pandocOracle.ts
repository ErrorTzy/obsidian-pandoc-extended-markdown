import { execFileSync } from 'child_process';

import { expandTabs } from '../../src/shared/tables/sourceLines';

const CONVERTER = 'tests/fixtures/convertNotes.lua';

/** Run a suite if Pandoc is installed, which only tests need. */
export const describeWithPandoc = hasPandoc() ? describe : describe.skip;

/**
 * Convert notes to HTML. One Pandoc process does this for all of them, as it takes long to start.
 * Unlike its command line, its Lua function does not replace tabs.
 */
export function convertNotes(notes: readonly string[], format: string): string[] {
    return JSON.parse(execFileSync('pandoc', ['lua', CONVERTER, format], {
        input: JSON.stringify(notes.map(note => note.split('\n').map(expandTabs).join('\n'))),
        encoding: 'utf8',
        maxBuffer: 1 << 26,
        timeout: 20000
    })) as string[];
}

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { timeout: 3000 });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return false;
        }
        throw error;
    }
}
