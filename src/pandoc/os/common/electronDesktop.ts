import { loadDesktopModule } from './nodeModule';
import type { PandocDesktopPort, PandocFileKind } from '../../core';

export class ElectronPandocDesktop implements PandocDesktopPort {
    async chooseFile(defaultPath?: string, kind?: PandocFileKind): Promise<string | undefined> {
        const electron = loadDesktopModule('electron');
        const result = await electron.remote.dialog.showOpenDialog({
            defaultPath,
            ...(kind ? { filters: [kind, { name: 'All files', extensions: ['*'] }] } : {}),
            properties: ['openFile']
        });

        return result.canceled ? undefined : result.filePaths[0];
    }

    async chooseFolder(defaultPath?: string): Promise<string | undefined> {
        const electron = loadDesktopModule('electron');
        const result = await electron.remote.dialog.showOpenDialog({
            defaultPath,
            properties: ['createDirectory', 'openDirectory']
        });

        return result.canceled ? undefined : result.filePaths[0];
    }

    async confirmOverwrite(path: string): Promise<string | undefined> {
        const electron = loadDesktopModule('electron');
        const result = await electron.remote.dialog.showSaveDialog({
            defaultPath: path,
            properties: ['showOverwriteConfirmation', 'createDirectory']
        });

        return result.canceled ? undefined : result.filePath;
    }

    async openOutput(path: string): Promise<void> {
        const electron = loadDesktopModule('electron');
        const error = await electron.remote.shell.openPath(path);
        if (error) throw new Error(error);
    }

    async revealOutput(path: string): Promise<void> {
        const electron = loadDesktopModule('electron');
        electron.remote.shell.showItemInFolder(path);
    }
}
