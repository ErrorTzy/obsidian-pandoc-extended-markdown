import { describe, expect, it } from '@jest/globals';

import { PandocPreviewSession } from '../../../src/pandoc/core/preview/previewSession';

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
            '/tmp/preview-2.html'
        ]);
    });
});
