import { describe, expect, it, jest } from '@jest/globals';

import { CitationLibrary } from '../../../../src/pandoc/core/citations/citationLibrary';
import { bundledStyleValue } from '../../../../src/pandoc/core/citations/styles';
import { createRunResult } from '../guiFixture';
import { createFileSystem, FILES } from './citationFixture';
import type { PandocRunRequest } from '../../../../src/pandoc/core/export/types';

const JSON_OUTPUT = JSON.stringify({ blocks: [
    { t: 'Para', c: [{ t: 'Str', c: '[1]' }] }, { t: 'Div', c: [['refs', [], []], [{ t: 'Para', c: [{ t: 'Str', c: 'Rudin' }] }]] }
] });

describe('the library of styles and sources', () => {
    function createLibrary(files = { ...FILES }) {
        const runProcess = jest.fn(async (_request: PandocRunRequest) => createRunResult({ stdout: JSON_OUTPUT }));
        const system = createFileSystem(files, { runProcess });
        const readText = jest.spyOn(system, 'readText');
        return { files, runProcess, readText, system, library: new CitationLibrary(system, () => undefined) };
    }

    it('says why a style cannot be used', async () => {
        const { library } = createLibrary();
        const describe = (path: string) => library.describeStyle(path, path);
        expect(await describe('/home/institute.csl'))
            .toMatchObject({ name: 'Institute', description: '/home/institute.csl', trouble: undefined });
        expect(await describe('/home/gone.csl'))
            .toMatchObject({ name: 'gone', isMissing: true, trouble: 'The file “gone.csl” is gone.' });
        expect((await describe('/home/text.csl')).trouble).toBe('This file is not a citation style.');
        expect((await describe('/home/journal.csl')).trouble).toContain('only refers to the style “elsevier-harvard”');
        expect(await describe(bundledStyleValue('apa'))).toMatchObject({ name: 'APA' });
    });

    it('calls Pandoc once for the sample of an own file, and again if the file changes', async () => {
        const { files, library, runProcess } = createLibrary();
        const sample = (path: string) => library.sample(path, path, 'en', { notePath: '/n.md', pandocPath: 'pandoc' });

        const expected = { citation: ['[1]'], entry: ['Rudin'] };
        await expect(Promise.all([sample('/home/institute.csl'), sample('/home/institute.csl')]))
            .resolves.toEqual([expected, expected]);
        expect(runProcess).toHaveBeenCalledTimes(1);
        expect(runProcess.mock.calls[0][0].args).toEqual(
            ['/n.md', '-f', 'markdown', '-t', 'json', '--citeproc', '--csl', '/home/institute.csl']);
        files['/home/institute.csl'] += '\n';
        await sample('/home/institute.csl');
        expect(runProcess).toHaveBeenCalledTimes(2);
    });

    it('does not call Pandoc for its own styles, and for those which Pandoc would download', async () => {
        const { library, runProcess } = createLibrary();
        const call = { notePath: '/n.md' };
        expect((await library.sample(bundledStyleValue('ieee'), '/x', 'en', call))?.citation).toEqual(
            ['The proof is standard [1, p. 89].']);
        expect(await library.sample('/home/journal.csl', '/home/journal.csl', 'en', call)).toBeUndefined();
        expect(await library.sample('/home/gone.csl', '/home/gone.csl', 'en', call)).toBeUndefined();
        expect(runProcess).not.toHaveBeenCalled();
    });

    it('reads sources again after they have changed', async () => {
        const { files, library } = createLibrary();
        const keys = async () => {
            const content = await library.readSources('/vault/References.bib');
            return content.state === 'read' ? [...content.bibliography.keys()] : content.state;
        };
        expect(await keys()).toEqual(['rudin', 'chen']);
        files['/vault/References.bib'] = '@book{new, title={x}}';
        expect(await keys()).toEqual(['new']);
        delete files['/vault/References.bib'];
        expect(await keys()).toBe('missing');
    });

    it('reads a file once until it changes, also one which is no list of sources', async () => {
        const { files, library, readText } = createLibrary();
        for (const path of ['/vault/References.bib', '/vault/data.json']) {
            readText.mockClear();
            const first = await library.readSources(path);
            expect(await library.readSources(path)).toEqual(first);
            expect(readText).toHaveBeenCalledTimes(1);
            // As long as before.
            files[path] = files[path].replace(/[a-z]/, 'x');
            await library.readSources(path);
            expect(readText).toHaveBeenCalledTimes(2);
        }
    });

    it('reads a file again which has just changed, as some disks only know the time in seconds', async () => {
        const { library, readText, system } = createLibrary();
        const modified = Date.now() - 500;
        system.statFile = async () => ({ size: 10, modified });
        await library.readSources('/vault/References.bib');
        await library.readSources('/vault/References.bib');
        expect(readText).toHaveBeenCalledTimes(2);
    });

    it('reads a file each time if the computer does not tell when it changed', async () => {
        const { library, readText, system } = createLibrary();
        system.statFile = async () => undefined;
        expect(await library.readSources('/vault/References.bib')).toMatchObject({ state: 'read' });
        await library.readSources('/vault/References.bib');
        expect(readText).toHaveBeenCalledTimes(2);
    });

    it('does not read a file above the size which the caller allows', async () => {
        const { library, readText } = createLibrary();
        expect(await library.readSources('/vault/References.bib', 10)).toEqual({ state: 'unknown' });
        expect(readText).not.toHaveBeenCalled();
        expect(await library.readSources('/vault/References.bib', 1000)).toMatchObject({ state: 'read' });
    });
});
