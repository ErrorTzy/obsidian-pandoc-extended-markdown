import { afterEach, describe, expect, it } from '@jest/globals';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocProfileEditorModal } from '../../../src/pandoc/gui/obsidian/modals/PandocProfileEditorModal';
import { createApp, createDependencies } from './guiFixture';

describe('PandocProfileEditorModal', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('keeps the options folded when it draws them anew', async () => {
        const modal = await openEditor();
        expect(commandOptions(modal).open).toBe(true);

        commandOptions(modal).open = false;
        commandOptions(modal).dispatchEvent(new Event('toggle'));
        addOption(modal);

        expect(commandOptions(modal).open).toBe(false);
    });
});

async function openEditor(): Promise<PandocProfileEditorModal> {
    const modal = new PandocProfileEditorModal({
        app: createApp(),
        manifest: { id: 'pandoc-extended-markdown' } as never,
        settings: { pandocExport: normalizePandocExportSettings({ enabled: true }) },
        saveSettings: async () => undefined
    }, createDependencies());
    document.body.appendChild(modal.containerEl);
    modal.open();
    await new Promise(resolve => window.setTimeout(resolve, 0));

    return modal;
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
