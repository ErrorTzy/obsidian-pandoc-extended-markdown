import { describe, expect, it, jest } from '@jest/globals';

import {
    ObsidianPandocUserInteractionPort
} from '../../../src/pandoc/gui/obsidian/notices';

describe('ObsidianPandocUserInteractionPort', () => {
    it('delegates file actions to the desktop adapter', async () => {
        const desktop = {
            chooseFolder: jest.fn(async () => '/exports'),
            confirmOverwrite: jest.fn(async path => path.replace('.html', '-copy.html')),
            openPath: jest.fn(async () => undefined),
            revealPath: jest.fn(async () => undefined)
        };
        const port = new ObsidianPandocUserInteractionPort({ desktop });

        await expect(port.chooseFolder({})).resolves.toBe('/exports');
        await expect(port.confirmOverwrite('/exports/note.html'))
            .resolves.toBe('/exports/note-copy.html');
        await port.openOutput('/exports/note.html');
        await port.revealOutput('/exports/note.html');

        expect(desktop.openPath).toHaveBeenCalledWith('/exports/note.html');
        expect(desktop.revealPath).toHaveBeenCalledWith('/exports/note.html');
    });

    it('uses an injected notice factory for progress and status messages', () => {
        const updates: string[] = [];
        const closed: string[] = [];
        const notices: Array<{ message: string; timeout?: number }> = [];
        const port = new ObsidianPandocUserInteractionPort({
            createNotice: (message, timeout) => {
                notices.push({ message, timeout });
                return {
                    hide: () => closed.push(message),
                    setMessage: nextMessage => updates.push(nextMessage)
                };
            }
        });

        const progress = port.showProgress('Exporting...');
        progress.update('Still exporting...');
        progress.close();
        port.showError('Export failed.');
        port.showSuccess('Exported.');

        expect(notices).toEqual([
            { message: 'Exporting...', timeout: 0 },
            { message: 'Export failed.', timeout: 8000 },
            { message: 'Exported.', timeout: undefined }
        ]);
        expect(updates).toEqual(['Still exporting...']);
        expect(closed).toEqual(['Exporting...']);
    });
});
