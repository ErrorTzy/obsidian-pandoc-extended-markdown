/**
 * @jest-environment node
 */
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { DesktopPandocSystem } from '../../../src/pandoc/os/common/desktopSystem';
import { itUnless, missingTools } from './tools';

const itWithPandoc = itUnless([...missingTools(['pandoc']), ...(process.platform === 'win32' ? ['a POSIX system'] : [])]);

/**
 * For Typst and the engines which read HTML, Pandoc puts its temporary files into the folder in which it
 * runs, which is the folder of the note.
 */
describe('a run of Pandoc which is cancelled', () => {
    let dir: string;

    beforeEach(() => {
        dir = realpathSync(mkdtempSync(join(tmpdir(), 'pandoc-cancel-')));
        mkdirSync(join(dir, 'notes'));
        mkdirSync(join(dir, 'bin'));
        writeFileSync(join(dir, 'notes', 'note.md'), '# Title\n\nText.\n');
        // Pandoc knows the engine by the name of its file. This one never ends.
        writeFileSync(join(dir, 'bin', 'typst'), '#!/bin/sh\nsleep 60\n', { mode: 0o755 });
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    itWithPandoc('leaves nothing in the folder of the note', async () => {
        const notes = join(dir, 'notes');
        const cancellation = new AbortController();
        const run = new DesktopPandocSystem().runProcess({
            executable: 'pandoc',
            args: ['note.md', '-o', join(dir, 'note.pdf'), `--pdf-engine=${join(dir, 'bin', 'typst')}`],
            cwd: notes,
            signal: cancellation.signal
        });
        await waitFor(() => readdirSync(notes).length > 1);

        cancellation.abort();

        await expect(run).resolves.toMatchObject({ ok: false, error: 'Cancelled.' });
        expect(readdirSync(notes)).toEqual(['note.md']);
    }, 20_000);
});

async function waitFor(condition: () => boolean): Promise<void> {
    while (!condition()) await new Promise(resolve => setTimeout(resolve, 10));
}
