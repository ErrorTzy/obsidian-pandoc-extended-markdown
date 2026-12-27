import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import {
    renderPandocExportSettingsSection
} from '../../../src/pandoc/gui/obsidian/settings/pandocExportSettingsSection';
import {
    PandocExportAdvancedSettingsModal
} from '../../../src/pandoc/gui/obsidian/settings/PandocExportAdvancedSettingsModal';
import type { PandocExportSettings, PandocRunRequest } from '../../../src/pandoc/core/export/types';
import type { PandocDesktopPort, PandocSystemPort } from '../../../src/pandoc/core/ports';
import {
    createApp,
    createDependencies,
    createDesktop,
    createRunResult,
    createSystem,
    recordNotices,
    recordQuestions
} from './guiFixture';

describe('Pandoc export settings section', () => {
    afterEach(() => {
        jest.restoreAllMocks();
        document.body.replaceChildren();
    });

    it('shows the custom output folder setting only when custom output is selected', async () => {
        const settings = normalizePandocExportSettings({
            enabled: true,
            defaultOutputFolderMode: 'current'
        });
        const saveSettings = jest.fn(async () => undefined);
        const container = document.createElement('div');

        renderPandocExportSettingsSection({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings
        }, container, createDependencies());

        expect(findSettingRow(container, 'Custom output folder')).toBeUndefined();

        const select = getSettingRow(container, 'Default output folder')
            .querySelector<HTMLSelectElement>('select');
        if (!select) throw new Error('Default output folder select not found.');
        fireSelectChange(select, 'custom');

        expect(getSettingRow(container, 'Custom output folder')).toBeTruthy();
        await flushPromises();
        expect(settings.defaultOutputFolderMode).toBe('custom');
        expect(saveSettings).toHaveBeenCalledTimes(1);

        fireSelectChange(select, 'vault');

        expect(findSettingRow(container, 'Custom output folder')).toBeUndefined();
    });

    it('checks for Pandoc in the environment of an export', async () => {
        const runProcess = jest.fn(async (_request: PandocRunRequest) => createRunResult({ stdout: 'pandoc 3.14' }));
        const container = document.createElement('div');

        renderPandocExportSettingsSection({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: normalizePandocExportSettings({ enabled: true }) } as never,
            saveSettings: async () => undefined
        }, container, createDependencies({
            system: createSystem({ runProcess }),
            platformEnvDefaults: { PATH: '/opt/homebrew/bin:${PATH}' },
            runtimeEnv: { PATH: '/usr/bin' }
        }));
        await settle();
        runProcess.mockClear();
        await clickButton(container, 'Check');
        await settle();

        expect(runProcess).toHaveBeenCalledWith(expect.objectContaining({
            args: ['--version'],
            env: expect.objectContaining({ PATH: '/opt/homebrew/bin:/usr/bin' })
        }));
    });

    it('only shows the other settings while the export is on', () => {
        const settings = normalizePandocExportSettings();
        const container = renderSection(settings);
        expect(findSettingRow(container, 'Pandoc path')).toBeUndefined();

        const toggle = getSettingRow(container, 'Enable Pandoc export').querySelector<HTMLInputElement>('input')!;
        toggle.checked = true;
        toggle.dispatchEvent(new Event('change'));

        expect(settings.enabled).toBe(true);
        expect(findSettingRow(container, 'Pandoc path')).toBeTruthy();
    });

    it('shows the installed programs', async () => {
        const container = renderSection({ enabled: true }, {
            runProcess: async () => createRunResult({ stdout: 'pandoc 3.14' }),
            findProgram: async name => `/usr/bin/${name}`
        });
        await settle();

        expect(getSettingRow(container, 'Pandoc').textContent).toContain('Version 3.14 (/usr/bin/pandoc).');
        expect(getSettingRow(container, 'PDF files').textContent).toContain('pdfLaTeX, or with XeLaTeX or LuaLaTeX');
        expect(container.querySelector('.pem-pandoc-problem')).toBeNull();
    });

    it('helps to install what is missing, and finds it without a restart', async () => {
        let isInstalled = false;
        const container = renderSection({ enabled: true }, {
            runProcess: async () => createRunResult({ stdout: 'pandoc 3.14' }),
            findProgram: async name => isInstalled || name === 'apt' ? `/usr/bin/${name}` : undefined
        });
        await settle();
        const pandoc = getSettingRow(container, 'Pandoc');
        expect(pandoc.textContent).toContain('Pandoc is needed to export.');
        expect(pandoc.textContent).toContain('sudo apt install pandoc');
        expect(getSettingRow(container, 'PDF files').textContent).toContain('sudo apt install texlive-xetex texlive-luatex lmodern');

        isInstalled = true;
        clickButtonSync(pandoc, 'Check again');
        await settle();

        expect(container.querySelector('.pem-pandoc-problem')).toBeNull();
    });

    it('uses the file of Pandoc which the user chooses, unless it is another program', async () => {
        const settings = normalizePandocExportSettings({ enabled: true });
        const files = ['/tools/other', '/tools/pandoc'];
        const container = renderSection(settings, {
            runProcess: async ({ executable }) =>
                createRunResult({ stdout: executable === '/tools/pandoc' ? 'pandoc 3.14' : 'other 1.0' }),
            findProgram: async name => name.startsWith('/tools/') ? name : undefined
        }, async () => files.shift());
        await settle();
        clickButtonSync(container, 'Locate it…');
        await settle();
        expect(settings.pandocPath).toBe('');

        clickButtonSync(container, 'Locate it…');
        await settle();
        await settle();

        expect(settings.pandocPath).toBe('/tools/pandoc');
        expect(getSettingRow(container, 'Pandoc path').querySelector('input')!.value).toBe('/tools/pandoc');
        expect(getSettingRow(container, 'Pandoc').textContent).toContain('3.14');
    });

    it('selects the custom output folder through the folder browser', async () => {
        const settings = normalizePandocExportSettings({
            enabled: true,
            defaultOutputFolderMode: 'custom',
            customOutputFolder: '/old'
        });
        const saveSettings = jest.fn(async () => undefined);
        const dependencies = createDependencies({
            desktop: createDesktop({ chooseFolder: jest.fn(async () => '/exports') })
        });
        const container = document.createElement('div');

        renderPandocExportSettingsSection({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings
        }, container, dependencies);

        await clickButton(getSettingRow(container, 'Custom output folder'), 'Browse');

        expect(dependencies.desktop.chooseFolder).toHaveBeenCalledWith('/old');
        expect(settings.customOutputFolder).toBe('/exports');
        expect(getSettingRow(container, 'Custom output folder')
            .querySelector<HTMLInputElement>('input')?.value).toBe('/exports');
        expect(saveSettings).toHaveBeenCalledTimes(1);
    });

    it('keeps advanced-only controls out of the main settings section', () => {
        const settings = normalizePandocExportSettings({
            enabled: true,
            env: { TEXINPUTS: '${pluginDir}/textemplate/:' }
        });
        const container = document.createElement('div');

        renderPandocExportSettingsSection({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings: async () => undefined
        }, container, createDependencies());

        expect(getSettingRow(container, 'Pandoc export (beta)')).toBeTruthy();
        expect(getSettingRow(container, 'Advanced Pandoc settings')).toBeTruthy();
        expect(findSettingRow(container, 'Pandoc export')).toBeUndefined();
        expect(findSettingRow(container, 'Confirm before replacing files')).toBeUndefined();
        expect(findSettingRow(container, 'Open output file after export')).toBeUndefined();
        expect(findSettingRow(container, 'Reveal output file after export')).toBeUndefined();
        expect(findSettingRow(container, 'Show progress notices')).toBeUndefined();
        expect(findSettingRow(container, 'Environment overrides')).toBeUndefined();
        expect(findSettingRow(container, 'Use environment variables in presets')).toBeUndefined();
        expect(findSettingRow(container, 'Pandoc preview')).toBeUndefined();
        expect(findSettingRow(container, 'Preview refresh delay')).toBeUndefined();
        expect(container.querySelector('textarea')).toBeNull();
    });

    it('offers no download of a renderer for ODT files', () => {
        const container = document.createElement('div');

        renderPandocExportSettingsSection({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: normalizePandocExportSettings({ enabled: true }) } as never,
            saveSettings: async () => undefined
        }, container, createDependencies());

        expect(getSettingRow(container, 'Advanced Pandoc settings')).toBeTruthy();
        expect(findSettingRow(container, 'ODT preview support')).toBeUndefined();
        expect(container.textContent).not.toMatch(/WebODF|Install/);
    });

    it('saves and removes advanced environment rows from a local draft', async () => {
        const settings = normalizePandocExportSettings({
            env: {
                TEXINPUTS: '${pluginDir}/textemplate/:',
                REMOVE_ME: 'old'
            }
        });
        const saveSettings = jest.fn(async () => undefined);
        const modal = new PandocExportAdvancedSettingsModal({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings
        }, createDependencies());

        modal.open();
        const delayInput = getSettingRow(modal.contentEl, 'Preview refresh delay')
            .querySelector<HTMLInputElement>('input');
        if (!delayInput) throw new Error('Preview refresh delay input not found.');
        fireInput(delayInput, '1200');
        getEnvRows(modal)[1].querySelector<HTMLButtonElement>('button')?.click();
        const inputs = getEnvRows(modal)[0].querySelectorAll<HTMLInputElement>('input');
        inputs[1].focus();
        fireInput(inputs[1], '${currentDir}/tex:');
        clickButtonSync(modal.contentEl, 'Add variable');
        const blankInputs = getEnvRows(modal)[1].querySelectorAll<HTMLInputElement>('input');
        fireInput(blankInputs[0], 'EMPTY_VALUE');
        fireInput(blankInputs[1], '');
        await clickButton(modal.contentEl, 'Save');

        expect(settings.env).toEqual({
            TEXINPUTS: '${currentDir}/tex:',
            EMPTY_VALUE: ''
        });
        expect(settings.preview.debounceMs).toBe(1200);
        expect(saveSettings).toHaveBeenCalledTimes(1);
        expect(modal.contentEl.textContent).toBe('');
    });

    it('discards advanced draft changes when cancelled', async () => {
        const settings = normalizePandocExportSettings({
            env: { TEXINPUTS: '${pluginDir}/textemplate/:' }
        });
        const saveSettings = jest.fn(async () => undefined);
        const modal = new PandocExportAdvancedSettingsModal({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings
        }, createDependencies());

        modal.open();
        clickButtonSync(modal.contentEl, 'Add variable');
        const inputs = getEnvRows(modal)[1].querySelectorAll<HTMLInputElement>('input');
        fireInput(inputs[0], 'NEW_VAR');
        fireInput(inputs[1], 'new');
        await clickButton(modal.contentEl, 'Cancel');

        expect(settings.env).toEqual({ TEXINPUTS: '${pluginDir}/textemplate/:' });
        expect(saveSettings).not.toHaveBeenCalled();
    });

    it('ignores blank env rows and rejects duplicate or nameless env rows', async () => {
        const settings = normalizePandocExportSettings();
        const saveSettings = jest.fn(async () => undefined);
        const plugin = {
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings
        };
        const validModal = new PandocExportAdvancedSettingsModal(plugin, createDependencies());

        validModal.open();
        clickButtonSync(validModal.contentEl, 'Add variable');
        clickButtonSync(validModal.contentEl, 'Add variable');
        fireInput(getEnvRows(validModal)[0].querySelectorAll<HTMLInputElement>('input')[0], 'PATH');
        fireInput(getEnvRows(validModal)[0].querySelectorAll<HTMLInputElement>('input')[1], '/bin');
        await clickButton(validModal.contentEl, 'Save');

        expect(settings.env).toEqual({ PATH: '/bin' });
        expect(saveSettings).toHaveBeenCalledTimes(1);

        const duplicateModal = new PandocExportAdvancedSettingsModal(plugin, createDependencies());
        duplicateModal.open();
        clickButtonSync(duplicateModal.contentEl, 'Add variable');
        const duplicateInputs = getEnvRows(duplicateModal)[1].querySelectorAll<HTMLInputElement>('input');
        fireInput(duplicateInputs[0], 'PATH');
        fireInput(duplicateInputs[1], '/other');
        await clickButton(duplicateModal.contentEl, 'Save');

        expect(settings.env).toEqual({ PATH: '/bin' });
        expect(saveSettings).toHaveBeenCalledTimes(1);

        const namelessModal = new PandocExportAdvancedSettingsModal(plugin, createDependencies());
        namelessModal.open();
        clickButtonSync(namelessModal.contentEl, 'Add variable');
        fireInput(getEnvRows(namelessModal)[1].querySelectorAll<HTMLInputElement>('input')[1], 'value');
        await clickButton(namelessModal.contentEl, 'Save');

        expect(settings.env).toEqual({ PATH: '/bin' });
        expect(saveSettings).toHaveBeenCalledTimes(1);
    });

    it('says that the switch for the variables of the system is also for exports', () => {
        const modal = openAdvanced(normalizePandocExportSettings()).modal;
        const row = getSettingRow(modal.contentEl, 'Use environment variables in presets');

        expect(row.querySelector('.setting-item-description')!.textContent).toBe(
            'Presets can then contain variables of your system such as ${HOME}, and the fields suggest them with ' +
            'their values, which can be secret. Without it, such a variable stays as it is written.'
        );
    });

    it('closes only the suggestions with Escape, and asks before it drops changes', async () => {
        const settings = normalizePandocExportSettings({ env: { TEXINPUTS: '' } });
        const { modal, saveSettings } = openAdvanced(settings);
        const { questions, answer } = recordQuestions();
        const pressEscape = () => document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        );
        const isOpen = () => modal.contentEl.childElementCount > 0;

        typeEnvValueForSuggestions(modal, '${p');
        expect(envSuggestionNames(modal)).toContain('${pluginDir}');
        pressEscape();
        expect([isOpen(), envSuggestionNames(modal), questions.length]).toEqual([true, [], 0]);

        pressEscape();
        expect(questions[0].contentEl.textContent).toContain('The advanced settings have changes which are not saved.');
        await answer('Keep editing');
        expect([isOpen(), settings.env]).toEqual([true, { TEXINPUTS: '' }]);

        modal.close();
        await answer('Save');
        await flushPromises();
        expect([isOpen(), settings.env, saveSettings.mock.calls.length]).toEqual([false, { TEXINPUTS: '${p' }, 1]);
    });

    it('closes without a question if nothing has changed, and drops changes if the user says so', async () => {
        const settings = normalizePandocExportSettings({ env: { TEXINPUTS: '' } });
        const { questions, answer } = recordQuestions();
        const unchanged = openAdvanced(settings).modal;
        unchanged.close();
        expect([unchanged.contentEl.childElementCount, questions.length]).toEqual([0, 0]);

        const { modal, saveSettings } = openAdvanced(settings);
        typeEnvValueForSuggestions(modal, '/tex');
        modal.close();
        await answer('Discard');
        expect([modal.contentEl.childElementCount, settings.env, saveSettings.mock.calls.length])
            .toEqual([0, { TEXINPUTS: '' }, 0]);
    });

    it.each([['100', '250'], ['99999', '5000'], ['soon', '700'], ['1200', '1200']])(
        'shows which delay of the preview is used for “%s”',
        async (typed, used) => {
            const settings = normalizePandocExportSettings();
            const { modal } = openAdvanced(settings);
            const input = getSettingRow(modal.contentEl, 'Preview refresh delay').querySelector<HTMLInputElement>('input')!;
            expect(getSettingRow(modal.contentEl, 'Preview refresh delay').textContent)
                .toContain('How long the preview waits after a change, in milliseconds (250 to 5000).');

            fireInput(input, typed);
            input.dispatchEvent(new FocusEvent('blur'));
            expect(input.value).toBe(used);
            await clickButton(modal.contentEl, 'Save');
            expect(settings.preview.debounceMs).toBe(Number(used));
        }
    );

    it.each([[':'], [';']])('shows an example of a list of folders with “%s”, as the system separates them', delimiter => {
        const modal = new PandocExportAdvancedSettingsModal({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: normalizePandocExportSettings({ env: { TEXINPUTS: '' } }) } as never,
            saveSettings: async () => undefined
        }, createDependencies({ system: createSystem({ pathDelimiter: () => delimiter }) }));
        modal.open();

        expect(getEnvRows(modal)[0].querySelectorAll('input')[1].placeholder).toBe(`\${pluginDir}/textemplate/${delimiter}`);
    });

    it('names what is wrong with a variable', async () => {
        const notices = recordNotices();
        const { modal } = openAdvanced(normalizePandocExportSettings({ env: { TEXINPUTS: '' } }));
        expect(getEnvRows(modal)[0].querySelector('button')!.getAttribute('aria-label')).toBe('Remove variable');
        expect(getEnvRows(modal)[0].querySelector('button')!.textContent).toBe('');

        clickButtonSync(modal.contentEl, 'Add variable');
        fireInput(getEnvRows(modal)[1].querySelectorAll<HTMLInputElement>('input')[1], 'value');
        await clickButton(modal.contentEl, 'Save');
        expect(notices).toEqual(['Give each value the name of its variable.']);
    });

    it('suggests runtime env variables only from the advanced opt-in toggle', () => {
        const settings = normalizePandocExportSettings({
            env: { TEXINPUTS: '' },
            suggestRuntimeEnvVariables: false
        });
        const modal = new PandocExportAdvancedSettingsModal({
            app: createApp(),
            manifest: { id: 'pandoc-extended-markdown' } as never,
            settings: { pandocExport: settings } as never,
            saveSettings: async () => undefined
        }, createDependencies({ runtimeEnv: { HOME: '/home/test' } }));

        modal.open();
        typeEnvValueForSuggestions(modal, '${H');
        expect(envSuggestionNames(modal)).not.toContain('${HOME}');

        const toggle = getSettingRow(modal.contentEl, 'Use environment variables in presets')
            .querySelector<HTMLInputElement>('input[type="checkbox"]');
        if (!toggle) throw new Error('Runtime env toggle not found.');
        toggle.checked = true;
        toggle.dispatchEvent(new Event('change', { bubbles: true }));

        typeEnvValueForSuggestions(modal, '${H');
        expect(envSuggestionNames(modal)).toContain('${HOME}');
    });
});

/** Opens the dialog in the document, so that keys reach it. */
function openAdvanced(settings: PandocExportSettings) {
    const saveSettings = jest.fn(async () => undefined);
    const modal = new PandocExportAdvancedSettingsModal({
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' } as never,
        settings: { pandocExport: settings } as never,
        saveSettings
    }, createDependencies());
    document.body.append(modal.containerEl);
    modal.open();
    return { modal, saveSettings };
}

function renderSection(
    settings: Partial<PandocExportSettings>,
    system: Partial<PandocSystemPort> = {},
    chooseFile: PandocDesktopPort['chooseFile'] = async () => undefined
): HTMLElement {
    const container = document.createElement('div');
    const pandocExport = 'profiles' in settings ? settings : normalizePandocExportSettings(settings);
    renderPandocExportSettingsSection({
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' } as never,
        settings: { pandocExport } as never,
        saveSettings: async () => undefined
    }, container, createDependencies({ system: createSystem(system), desktop: createDesktop({ chooseFile }) }));
    return container;
}

/** Waits for the search for programs. */
function settle(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

async function clickButton(container: HTMLElement, label: string): Promise<void> {
    clickButtonSync(container, label);
    await Promise.resolve();
    await Promise.resolve();
}

function clickButtonSync(container: HTMLElement, label: string): void {
    getButton(container, label).click();
}

function getButton(container: HTMLElement, label: string): HTMLButtonElement {
    const button = Array.from(container.querySelectorAll('button'))
        .find(item => item.textContent === label);
    if (!button) throw new Error(`Button not found: ${label}`);

    return button;
}

function findSettingRow(container: HTMLElement, name: string): HTMLElement | undefined {
    const rows = Array.from(container.querySelectorAll<HTMLElement>('.setting-item'));
    return rows.find(item => item.querySelector('.setting-item-name')?.textContent === name);
}

function getSettingRow(container: HTMLElement, name: string): HTMLElement {
    const row = findSettingRow(container, name);
    if (!row) throw new Error(`Setting not found: ${name}`);

    return row;
}

function getEnvRows(modal: PandocExportAdvancedSettingsModal): HTMLElement[] {
    return Array.from(modal.contentEl.querySelectorAll<HTMLElement>('.pem-pandoc-env-row'))
        .filter(row => !row.classList.contains('pem-pandoc-env-header'));
}

function fireInput(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

function fireSelectChange(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function flushPromises(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
}

function typeEnvValueForSuggestions(
    modal: PandocExportAdvancedSettingsModal,
    value: string
): void {
    const input = getEnvRows(modal)[0]
        .querySelectorAll<HTMLInputElement>('input')[1];
    input.focus();
    fireInput(input, value);
}

function envSuggestionNames(modal: PandocExportAdvancedSettingsModal): string[] {
    return Array.from(modal.contentEl.querySelectorAll<HTMLElement>('.pem-pandoc-variable-suggestion-name'))
        .map(item => item.textContent ?? '');
}
