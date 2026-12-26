import { createInput } from '../modals/controls';
import { createSwitch } from './elements';
import { createSettingRow } from './settingRow';
import type { OptionsDialog } from './dialog';

/** The fields of a preset which runs a command of the user instead of Pandoc with options. */
export class OwnCommandOptions {
    constructor(container: HTMLElement, { controller, onChange }: OptionsDialog) {
        const draft = controller.presets.selectedDraft();
        const command = createSettingRow(
            container, 'Your command', 'Variables such as ${currentPath} and ${outputPath} stand for the files of an export.'
        );
        command.element.addClass('pem-export-own-command');
        const text = command.control.createEl('textarea', { attr: { 'aria-label': 'Your command', spellcheck: 'false' } });
        text.value = draft.customCommandTemplate;
        text.oninput = () => {
            draft.customCommandTemplate = text.value;
            onChange();
        };

        const extension = createSettingRow(container, 'Ending of the file');
        createInput(extension.control, draft.extension, value => {
            draft.extension = value;
            onChange();
        }, 'text', '.html').setAttribute('aria-label', 'Ending of the file');

        const shell = createSettingRow(container, 'Run it in a shell', 'Only needed for commands with pipes and the like.');
        createSwitch(shell.control, 'Run it in a shell', draft.customShell, isOn => {
            draft.customShell = isOn;
            onChange();
        });
    }
}
