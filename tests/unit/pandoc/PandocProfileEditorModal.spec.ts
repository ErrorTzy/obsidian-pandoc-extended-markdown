import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocProfileEditorModal } from '../../../src/pandoc/gui/obsidian/modals/PandocProfileEditorModal';
import { clickButton, createApp, createDependencies, recordNotices, recordQuestions } from './guiFixture';

describe('PandocProfileEditorModal', () => {
    afterEach(() => {
        document.body.innerHTML = '';
        jest.restoreAllMocks();
    });

    it('keeps the options folded when it draws them anew', async () => {
        const modal = await openEditor();
        expect(commandOptions(modal).open).toBe(true);

        commandOptions(modal).open = false;
        commandOptions(modal).dispatchEvent(new Event('toggle'));
        addOption(modal);

        expect(commandOptions(modal).open).toBe(false);
    });

    it('brings back deleted built-in presets', async () => {
        const notices = recordNotices();
        const settings = normalizePandocExportSettings({ enabled: true });
        settings.profiles = settings.profiles.filter(({ id }) => id !== 'docx');
        const modal = await openEditor(settings);

        clickButton(modal.contentEl, 'Bring back built-in presets');
        expect(notices).toEqual(['Brought back: DOCX.']);
        clickButton(modal.contentEl, 'Save and close');
        await nextTask();

        expect(settings.profiles.map(({ id }) => id)).toContain('docx');
        expect(modal.contentEl.childElementCount).toBe(0);
    });

    it('asks before it drops a deletion, which only “Save and close” saves', async () => {
        const { questions, answer } = recordQuestions();
        const settings = normalizePandocExportSettings({ enabled: true });
        const modal = await openEditor(settings);
        clickButton(modal.contentEl, 'Delete current');
        expect(questions).toEqual([]);

        clickButton(modal.contentEl, 'Cancel changes');
        expect(questions[0].contentEl.textContent).toContain('“Markdown”');
        await answer('Save');
        await nextTask();

        expect(settings.profiles.map(({ id }) => id)).not.toContain('markdown');
        expect(modal.contentEl.childElementCount).toBe(0);
    });
});

async function openEditor(
    pandocExport = normalizePandocExportSettings({ enabled: true })
): Promise<PandocProfileEditorModal> {
    const modal = new PandocProfileEditorModal({
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' } as never,
        settings: { pandocExport },
        saveSettings: async () => undefined
    }, createDependencies());
    document.body.appendChild(modal.containerEl);
    modal.open();
    await nextTask();

    return modal;
}

function nextTask(): Promise<void> {
    return new Promise(resolve => window.setTimeout(resolve, 0));
}

function commandOptions(modal: PandocProfileEditorModal): HTMLDetailsElement {
    return modal.contentEl.querySelector<HTMLDetailsElement>('details.pem-pandoc-option-section')!;
}

/** Adding a row draws the whole dialog anew. */
function addOption(modal: PandocProfileEditorModal): void {
    const rows = modal.contentEl.querySelectorAll('.pem-pandoc-builder-row').length;
    Array.from(modal.contentEl.querySelectorAll('button')).find(({ textContent }) => textContent === '+')!.click();
    expect(modal.contentEl.querySelectorAll('.pem-pandoc-builder-row')).toHaveLength(rows + 1);
}
