import { importDesktopModule } from './nodeModule';
import type { PandocDesktopPort } from '../../core';

type ElectronModule = typeof import('electron');

export class ElectronPandocDesktop implements PandocDesktopPort {
    async chooseFile(defaultPath?: string): Promise<string | undefined> {
        const electron = await importElectron();
        const result = await electron.remote.dialog.showOpenDialog({
            defaultPath,
            properties: ['openFile']
        });

        return result.canceled ? undefined : result.filePaths[0];
    }

    async chooseFolder(defaultPath?: string): Promise<string | undefined> {
        const electron = await importElectron();
        const result = await electron.remote.dialog.showOpenDialog({
            defaultPath,
            properties: ['createDirectory', 'openDirectory']
        });

        return result.canceled ? undefined : result.filePaths[0];
    }

    async confirmOverwrite(path: string): Promise<string | undefined> {
        const electron = await importElectron();
        const result = await electron.remote.dialog.showSaveDialog({
            defaultPath: path,
            properties: ['showOverwriteConfirmation', 'createDirectory']
        });

        return result.canceled ? undefined : result.filePath;
    }

    async openOutput(path: string): Promise<void> {
        const electron = await importElectron();
        const error = await electron.remote.shell.openPath(path);
        if (error) throw new Error(error);
    }

    async revealOutput(path: string): Promise<void> {
        const electron = await importElectron();
        electron.remote.shell.showItemInFolder(path);
    }
}

async function importElectron(): Promise<ElectronModule> {
    return importDesktopModule<ElectronModule>('electron');
}
