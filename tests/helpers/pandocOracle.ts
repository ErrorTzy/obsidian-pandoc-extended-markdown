import { execFileSync } from 'child_process';

import { expandTabs } from '../../src/shared/blocks/sourceLines';

const CONVERTER = 'tests/fixtures/convertNotes.lua';

/** Runs a suite if Pandoc is installed, which only tests need. */
export { describeWithPandoc } from '../integration/pandoc/tools';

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
