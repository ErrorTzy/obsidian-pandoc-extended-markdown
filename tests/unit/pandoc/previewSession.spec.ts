import { describe, expect, it } from '@jest/globals';

import { PandocPreviewSession, previewFilesFolder } from '../../../src/pandoc/core/preview/previewSession';

describe('PandocPreviewSession', () => {
    it('removes stale preview output and keeps current output tracked', async () => {
        const removed: string[] = [];
        let tempFileCount = 0;
        const session = new PandocPreviewSession({
            makeTempPath: async extension => {
                tempFileCount += 1;
                return `/tmp/preview-${tempFileCount}${extension}`;
            },
            remove: async path => {
                removed.push(path);
            }
        });

        const stale = await session.beginRun('.html');
        const current = await session.beginRun('.html');

        expect(stale.signal.aborted).toBe(true);
        expect(current.signal.aborted).toBe(false);
        expect(await session.removeIfStale(stale)).toBe(true);
        expect(await session.removeIfStale(current)).toBe(false);
        expect(removed).toEqual(['/tmp/preview-1.html']);

        await session.cleanup();
        expect(current.signal.aborted).toBe(true);

        expect(removed).toEqual([
            '/tmp/preview-1.html',
            '/tmp/preview-2.html',
            '/tmp/pandoc-preview-files'
        ]);
    });

    it('removes what the options of its previews wrote besides the files', async () => {
        const removed: string[] = [];
        const paths = ['/tmp/a/preview-1.html', '/tmp/a/preview-2.docx'];
        const session = new PandocPreviewSession({
            makeTempPath: async () => paths.shift()!,
            remove: async path => {
                removed.push(path);
            }
        });
        await session.beginRun('.html');
        await session.createTempFile('.docx');

        await session.cleanup();

        expect(removed).toEqual(['/tmp/a/preview-1.html', '/tmp/a/preview-2.docx', previewFilesFolder('/tmp/a/preview-1.html')]);
        expect(previewFilesFolder('/tmp/a/preview-1.html')).toBe('/tmp/a/pandoc-preview-files');
    });

    it('ends also if a file cannot be removed, as one which Windows still has open', async () => {
        const tried: string[] = [];
        const session = new PandocPreviewSession({
            makeTempPath: async extension => `/tmp/preview${extension}`,
            remove: async path => {
                tried.push(path);
                throw new Error('EBUSY');
            }
        });
        const stale = await session.beginRun('.html');
        await session.beginRun('.pdf');

        await expect(session.removeIfStale(stale)).resolves.toBe(true);
        await expect(session.cleanup()).resolves.toBeUndefined();
        expect(tried).toEqual(['/tmp/preview.html', '/tmp/preview.pdf', '/tmp/pandoc-preview-files']);
    });
});
