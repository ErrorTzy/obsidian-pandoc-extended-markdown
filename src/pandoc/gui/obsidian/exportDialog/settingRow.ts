/** One line of “Simple”: a name, what it means, and its control. */
export interface SettingRow {
    element: HTMLElement;
    control: HTMLElement;
    showDescription(text: string): void;
}

export function createSettingRow(container: HTMLElement, name: string, description = ''): SettingRow {
    const element = container.createDiv({ cls: 'pem-export-setting' });
    const info = element.createDiv({ cls: 'pem-export-setting-info' });
    info.createDiv({ cls: 'pem-export-setting-name', text: name });
    const descriptionEl = info.createDiv({ cls: 'pem-export-setting-description', text: description });
    return {
        element,
        control: element.createDiv({ cls: 'pem-export-setting-control' }),
        showDescription: text => descriptionEl.setText(text)
    };
}
