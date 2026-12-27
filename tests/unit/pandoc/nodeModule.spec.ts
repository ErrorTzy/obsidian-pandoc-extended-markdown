import * as fs from 'node:fs';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import { loadDesktopModule } from '../../../src/pandoc/os/common/nodeModule';
import { restoreNodeModules } from './desktopFixture';

describe('modules of Node and Electron', () => {
    afterEach(restoreNodeModules);

    it('are loaded with the require of Obsidian', () => {
        const electron = { remote: {} };
        const load = jest.fn((name: string) => name === 'electron' ? electron : fs);
        window.require = load as unknown as NodeJS.Require;

        expect(loadDesktopModule('fs')).toBe(fs);
        expect(loadDesktopModule('electron')).toBe(electron);
        expect(load.mock.calls).toEqual([['fs'], ['electron']]);
    });

    // Mobile has none. Nothing of the export is offered there, so this only says what went wrong.
    it('are not there without it', () => {
        window.require = undefined as never;

        expect(() => loadDesktopModule('fs')).toThrow('desktop app');
    });

    // The settings create them on mobile too, where they only say that the export needs a computer.
    it('are not needed to create and end the dependencies of the plugin', () => {
        window.require = undefined as never;

        expect(() => createPandocDependencies().dispose()).not.toThrow();
    });
});
