import { Menu } from 'obsidian';

import { fileTypesOfTile } from '../../../core';
import { createIcon } from './elements';
import type { FileType, FileTypeTile, PandocExportController } from '../../../core';
import type { ExportDialogPart } from './dialog';

interface Tile {
    id: FileTypeTile;
    name: string;
    text: string;
    icon: string;
}

const TILES: Tile[] = [
    ...(['word', 'pdf', 'web'] as const).map(id => {
        const { name, description = '', icon } = fileTypesOfTile(id)[0];
        return { id, name, text: description, icon };
    }),
    { id: 'slides', name: 'Slides', text: 'PowerPoint, PDF, or web', icon: 'presentation' },
    { id: 'more', name: 'More', text: 'E-book, Markdown, …', icon: 'more-horizontal' }
];
const YOUR_COMMANDS = 'custom';

/** Chooses the type of the file. Each tile stands for the presets which make such files. */
export class FileTypeTiles implements ExportDialogPart {
    private readonly controller: PandocExportController;
    private readonly onChoose: () => void;
    private readonly buttons = new Map<FileTypeTile, { button: HTMLElement; name: HTMLElement; text: HTMLElement }>();

    constructor(parent: HTMLElement, controller: PandocExportController, onChoose: () => void) {
        this.controller = controller;
        this.onChoose = onChoose;
        const container = parent.createDiv({ cls: 'pem-export-tiles', attr: { role: 'group', 'aria-label': 'File type' } });
        for (const tile of TILES) this.renderTile(container, tile);
        this.update();
    }

    update(): void {
        const type = this.controller.fileType();
        for (const { id, name, text } of TILES) {
            const tile = this.buttons.get(id)!;
            const isOther = id === 'more' && type.tile === 'more';
            tile.button.setAttribute('aria-pressed', String(type.tile === id));
            tile.name.setText(isOther ? type.name : name);
            tile.text.setText(isOther ? 'Other file type' : text);
        }
    }

    private renderTile(container: HTMLElement, { id, icon }: Tile): void {
        const button = container.createEl('button', { cls: 'pem-export-tile', attr: { 'data-tile': id } });
        createIcon(button, icon);
        const texts = button.createSpan({ cls: 'pem-export-tile-text' });
        this.buttons.set(id, {
            button,
            name: texts.createSpan({ cls: 'pem-export-tile-name' }),
            text: texts.createSpan({ cls: 'pem-export-tile-description' })
        });
        if (id === 'more') {
            createIcon(button, 'chevron-down', 'pem-export-chevron');
            button.setAttribute('aria-haspopup', 'menu');
        }
        button.onclick = () => this.choose(id, button);
    }

    private choose(tile: FileTypeTile, button: HTMLElement): void {
        const { controller } = this;
        if (tile === 'more') {
            this.showOtherTypes(button);
            return;
        }
        if (controller.fileType().tile === tile) return;
        if (tile === 'slides') controller.selectSlides();
        else controller.selectType(fileTypesOfTile(tile)[0].id);
        this.onChoose();
    }

    private showOtherTypes(button: HTMLElement): void {
        const { controller } = this;
        const menu = new Menu();
        let group: string | undefined;
        for (const type of controller.otherTypes()) {
            if (type.group !== group) {
                group = type.group;
                menu.addItem(item => item.setTitle(group ?? '').setIsLabel(true));
            }
            this.addTypeItems(menu, type);
        }
        showMenuBelow(menu, button);
    }

    private addTypeItems(menu: Menu, type: FileType): void {
        const { controller } = this;
        const add = (title: string, isChosen: boolean, choose: () => void) => menu.addItem(item => item
            .setTitle(title)
            .setIcon(type.icon)
            .setChecked(isChosen)
            .onClick(() => {
                choose();
                this.onChoose();
            }));
        const selected = controller.presets.selectedDraft().id;
        // Commands have nothing in common but that they are commands.
        if (type.id === YOUR_COMMANDS) {
            for (const { id, name } of controller.presetsOfType(type.id)) {
                add(name, id === selected, () => controller.selectPreset(id));
            }
        } else {
            add(type.name, type.id === controller.fileType().id, () => controller.selectType(type.id));
        }
    }
}

/** Shows a menu where people look for it, also if they have pressed Enter instead of the mouse. */
export function showMenuBelow(menu: Menu, button: HTMLElement): void {
    const { left, bottom } = button.getBoundingClientRect();
    menu.showAtPosition({ x: left, y: bottom + 4 }, button.ownerDocument);
}
