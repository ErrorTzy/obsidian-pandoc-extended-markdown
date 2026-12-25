import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { App, Platform, TFile } from 'obsidian';
import type { Command } from 'obsidian';

import { COMMANDS } from '../../../src/core/constants';
import { registerPandocExportCommands } from '../../../src/pandoc/gui/obsidian/commands/registerPandocCommands';
import { PandocExportModal } from '../../../src/pandoc/gui/obsidian/modals/PandocExportModal';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import type { PandocCommandPlugin } from '../../../src/pandoc/gui/obsidian/commands/registerPandocCommands';
import { createDependencies } from './guiFixture';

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
        const { app, commands, getDependencies } = registerCommands();
        const exportCommand = commands.find(({ id }) => id === COMMANDS.PANDOC_EXPORT)!;

        void exportCommand.callback!();
        expect(getDependencies).not.toHaveBeenCalled();

        jest.mocked(app.workspace.getActiveFile).mockReturnValue(new TFile());
        void exportCommand.callback!();
        expect(getDependencies).toHaveBeenCalledTimes(1);
    });
});

function registerCommands() {
    const app = new App();
    const commands: Command[] = [];
    const settings = normalizeSettings();
    settings.pandocExport.enabled = true;
    const getDependencies = jest.fn(() => createDependencies());

    registerPandocExportCommands({
        app,
        manifest: { id: 'pandoc-extended-markdown' },
        settings,
        saveSettings: async () => undefined,
        addCommand: (command: Command) => commands.push(command),
        registerEvent: () => undefined
    } as unknown as PandocCommandPlugin, getDependencies);

    return { app, commands, getDependencies };
}
