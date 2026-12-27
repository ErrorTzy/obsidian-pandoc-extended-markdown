import { Menu } from 'obsidian';

import { basename } from '../../../core';
import { createButton } from '../modals/controls';
import { hasFocus } from '../modals/ownWindow';
import { createIcon } from './elements';
import { showMenuBelow } from './fileTypeTiles';
import type { PandocDesktopPort, PandocExportController } from '../../../core';
import type { ExportDialogPart } from './dialog';

export interface ExportFooterConfig {
    controller: PandocExportController;
    desktop: Pick<PandocDesktopPort, 'chooseFolder'>;
    noteFolder: string;
    vaultFolder: string;
    onChange: () => void;
    onCancel: () => void;
    onExport: () => void;
}

/** The name and the folder of the file, and the buttons, which are always visible. */
export class ExportFooter implements ExportDialogPart {
    private readonly config: ExportFooterConfig;
    private readonly nameInput: HTMLInputElement;
    private readonly extensionEl: HTMLElement;
    private readonly folderButton: HTMLElement;
    private readonly folderEl: HTMLElement;
    private readonly problemEl: HTMLElement;
    private readonly exportButton: HTMLButtonElement;
    /** The folder of the preset or of the settings, before the user has chosen another one. */
    private standardFolder?: string;
    private hasChosenFolder = false;

    constructor(parent: HTMLElement, config: ExportFooterConfig) {
        this.config = config;
        const footer = parent.createDiv({ cls: 'pem-export-footer' });
        this.problemEl = footer.createDiv({ cls: 'pem-export-footer-problem', attr: { role: 'alert' } });
        const row = footer.createDiv({ cls: 'pem-export-footer-row' });
        const target = row.createDiv({ cls: 'pem-export-save-as' });
        target.createEl('label', { text: 'Save as', attr: { for: 'pem-export-name' } });
        const field = target.createDiv({ cls: 'pem-export-name-field' });
        this.nameInput = field.createEl('input', {
            type: 'text', cls: 'pem-export-name', attr: { id: 'pem-export-name', spellcheck: 'false' }
        });
        this.extensionEl = field.createSpan({ cls: 'pem-export-extension' });
        target.createSpan({ text: 'in' });
        this.folderButton = target.createEl('button', { cls: 'pem-export-folder', attr: { 'aria-haspopup': 'menu' } });
        createIcon(this.folderButton, 'folder');
        this.folderEl = this.folderButton.createSpan({ cls: 'pem-export-folder-name' });
        createIcon(this.folderButton, 'chevron-down', 'pem-export-chevron');

        createButton(row, 'Cancel', config.onCancel);
        this.exportButton = createButton(row, 'Export', config.onExport);
        this.exportButton.addClass('mod-cta');
        this.nameInput.oninput = () => {
            config.controller.setOutputName(this.nameInput.value);
            config.onChange();
            this.update();
        };
        this.nameInput.onkeydown = event => {
            if (event.key === 'Enter' && !event.isComposing) config.onExport();
        };
        this.nameInput.onblur = () => this.update();
        this.folderButton.onclick = () => this.showFolders();
        this.update();
    }

    update(): void {
        const { controller } = this.config;
        const { name, extension, folder } = controller.target();
        const problem = controller.targetProblem();
        if (!this.hasChosenFolder) this.standardFolder = folder;
        // The text which the user is typing should stay as it is.
        if (!hasFocus(this.nameInput)) this.nameInput.value = name;
        this.nameInput.setAttribute('aria-invalid', String(problem !== undefined));
        this.extensionEl.setText(extension);
        this.folderEl.setText(this.folderName(folder));
        this.folderButton.setAttribute('aria-label', `Folder: ${folder}`);
        this.problemEl.setText(problem ?? '');
    }

    setRunning(isRunning: boolean): void {
        this.exportButton.disabled = isRunning;
        this.exportButton.setText(isRunning ? 'Exporting…' : 'Export');
    }

    private showFolders(): void {
        const { controller, noteFolder, vaultFolder } = this.config;
        const current = controller.target().folder;
        const menu = new Menu();
        const texts = new Map<string, string>([
            ...(this.standardFolder ? [[this.standardFolder, 'As in the preset'] as [string, string]] : []),
            [vaultFolder, 'Vault'],
            [noteFolder, 'Folder of the note']
        ]);
        if (!texts.has(current)) texts.set(current, '');
        for (const [folder, text] of texts) {
            const name = this.folderName(folder);
            menu.addItem(item => item
                .setTitle(text && text !== name ? `${text}: ${name}` : name)
                .setIcon('folder')
                .setChecked(folder === current)
                .onClick(() => this.setFolder(folder)));
        }
        menu.addSeparator();
        menu.addItem(item => item.setTitle('Choose another folder…').onClick(() => {
            void this.config.desktop.chooseFolder(current).then(folder => {
                if (folder) this.setFolder(folder);
            });
        }));
        showMenuBelow(menu, this.folderButton);
    }

    private setFolder(folder: string): void {
        this.hasChosenFolder = true;
        this.config.controller.setOutputFolder(folder);
        this.config.onChange();
        this.update();
    }

    /** The vault has a name of its own, as its folder can be called anything. */
    private folderName(folder: string): string {
        return folder === this.config.vaultFolder ? 'Vault' : basename(folder) || folder;
    }
}
