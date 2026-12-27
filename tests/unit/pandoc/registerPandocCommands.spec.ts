import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { App, Platform } from 'obsidian';
import type { Command, TFile } from 'obsidian';

import { COMMANDS } from '../../../src/core/constants';
import { registerPandocExportCommands } from '../../../src/pandoc/gui/obsidian/commands/registerPandocCommands';
import { PandocExportModal } from '../../../src/pandoc/gui/obsidian/modals/PandocExportModal';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import type { PandocCommandPlugin } from '../../../src/pandoc/gui/obsidian/commands/registerPandocCommands';
import { createFile } from '../../helpers/obsidianFakes';
import { clickButton, createDependencies, createSystem, recordNotices } from './guiFixture';
import type { PandocSystemPort } from '../../../src/pandoc/core/ports';

describe('registerPandocExportCommands', () => {
    afterEach(() => {
        Platform.isDesktop = true;
        jest.restoreAllMocks();
    });

    it('skips desktop commands on mobile', () => {
        Platform.isDesktop = false;

        expect(registerCommands().commands).toEqual([]);
    });

    it('only asks for the dependencies when it needs them', () => {
        jest.spyOn(PandocExportModal.prototype, 'open').mockImplementation(() => undefined);
        const { exportCommand, getDependencies } = registerCommands();

        expect(exportCommand.checkCallback!(true)).toBe(true);
        expect(getDependencies).not.toHaveBeenCalled();

        exportCommand.checkCallback!(false);
        expect(getDependencies).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['note.md', true],
        ['paper.pdf', false],
        ['board.canvas', false],
        ['', false]
    ])('offers the export of %s: %s', (path, isOffered) => {
        const { commands, fileMenu } = registerCommands({ activePath: path });

        expect(commands.map(command => command.checkCallback!(true))).toEqual([isOffered, isOffered]);
        const addItem = jest.fn();
        if (path) fileMenu({ addItem }, createFile(path));
        expect(addItem).toHaveBeenCalledTimes(isOffered ? 1 : 0);
    });

    it('offers to switch the export on, and goes on with it', () => {
        const notices = recordNotices();
        const open = jest.spyOn(PandocExportModal.prototype, 'open').mockImplementation(() => undefined);
        const { exportCommand, settings } = registerCommands({ enabled: false });

        exportCommand.checkCallback!(false);
        expect(open).not.toHaveBeenCalled();
        expect(settings.pandocExport.enabled).toBe(false);

        clickButton(notices[0] as DocumentFragment, 'Switch on and export');
        expect(settings.pandocExport.enabled).toBe(true);
        expect(open).toHaveBeenCalledTimes(1);
    });

    it('says which presets of data.json it could not read', () => {
        const notices = recordNotices();
        const unread = [{ id: 'mine', name: 'My command', type: 'custom', commandTemplate: 'x' }];

        registerCommands({ unread });
        expect(notices).toEqual([expect.stringContaining('“My command”: “extension” is missing.')]);

        registerCommands({ unread, enabled: false });
        registerCommands();
        expect(notices).toHaveLength(1);
    });

    it('shows what goes wrong in an export with the previous settings', async () => {
        const notices = recordNotices();
        const system = createSystem({ readText: () => Promise.reject(new Error('unused')) });
        system.findProgram = () => Promise.reject(new Error('EACCES: permission denied'));
        const { commands, settings } = registerCommands({ system });
        Object.assign(settings.pandocExport, { lastExportProfileId: 'html', lastOutputFolder: '/exports' });

        commands.find(({ id }) => id === COMMANDS.PANDOC_EXPORT_PREVIOUS)!.checkCallback!(false);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(notices).toContain('The export failed: EACCES: permission denied');
    });

    it('opens the dialog if the preset of the last export was deleted', async () => {
        const open = jest.spyOn(PandocExportModal.prototype, 'open').mockImplementation(() => undefined);
        const { commands, settings } = registerCommands();
        Object.assign(settings.pandocExport, { lastExportProfileId: 'deleted', lastOutputFolder: '/exports' });

        commands.find(({ id }) => id === COMMANDS.PANDOC_EXPORT_PREVIOUS)!.checkCallback!(false);

        expect(open).toHaveBeenCalledTimes(1);
    });
});

function registerCommands({ activePath = 'note.md', enabled = true, unread = [], system }: {
    activePath?: string;
    enabled?: boolean;
    unread?: unknown[];
    system?: PandocSystemPort;
} = {}) {
    const app = new App();
    jest.mocked(app.workspace.getActiveFile).mockReturnValue(activePath ? createFile(activePath) : null);
    const commands: Command[] = [];
    const settings = normalizeSettings({ pandocExport: { profiles: unread } } as never);
    settings.pandocExport.enabled = enabled;
    const getDependencies = jest.fn(() => createDependencies({ system }));

    registerPandocExportCommands({
        app,
        manifest: { id: 'pandoc-extended-markdown', dir: '.obsidian/plugins/pandoc-extended-markdown' },
        settings,
        saveSettings: async () => undefined,
        addCommand: (command: Command) => commands.push(command),
        registerEvent: () => undefined
    } as unknown as PandocCommandPlugin, getDependencies);
    const fileMenu = jest.mocked(app.workspace.on).mock.calls[0]?.[1] as (menu: unknown, file: TFile) => void;
    const exportCommand = commands.find(({ id }) => id === COMMANDS.PANDOC_EXPORT)!;

    return { commands, exportCommand, fileMenu, getDependencies, settings };
}
