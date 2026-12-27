import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DEFAULT_EXPORT_PROFILES } from '../../../../src/pandoc/core/settings/defaultProfiles';
import { openExportDialog, type } from '../exportDialogFixture';
import { moveToPopout } from '../popoutFixture';
import type { ExportDialogRequest } from '../exportDialogFixture';

describe.each([
    ['the main window', false],
    ['a popout window', true]
])('the export dialog in %s', (_name, isPopout) => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    /** Returns the document in which the dialog is. */
    const open = async (request?: ExportDialogRequest) => {
        const opened = await openExportDialog(request);
        return { ...opened, shown: isPopout ? moveToPopout(opened.modal.containerEl) : document };
    };

    it('keeps the name of the file as it is typed', async () => {
        const { ui } = await open();
        const name = ui.name();
        name.focus();

        type(name, 'my ');
        expect(name.value).toBe('my ');
        type(name, 'my report.docx');
        expect(name.value).toBe('my report.docx');
    });

    it('keeps the variables of a value while it is typed', async () => {
        const { modal, ui } = await open();
        ui.showAll();
        ui.search('--metadata-file');
        const input = ui.find<HTMLInputElement>('.pem-export-list input.pem-pandoc-string-input')!;
        input.focus();

        type(input, '${currentDir}/meta.yaml');
        await jest.advanceTimersByTimeAsync(1000);
        expect(input.value).toBe('${currentDir}/meta.yaml');
        type(input, `${input.value}x`);
        await jest.advanceTimersByTimeAsync(1000);

        expect(input.value).toBe('${currentDir}/meta.yamlx');
        expect(JSON.stringify(modal['controller']!.presets.selectedDraft().optionRows))
            .toContain('${currentDir}/meta.yamlx');
        input.blur();
        expect(input.value).toBe('/vault/Papers/meta.yamlx');
    });

    it('keeps the focus when the options are drawn anew', async () => {
        const { shown, ui } = await open();
        ui.showAll();
        ui.showPage('document');
        const name = () => ui.option('Table of contents depth').querySelector('button')!;
        const first = name();
        first.focus();

        first.click();

        expect(name()).not.toBe(first);
        expect(shown.activeElement).toBe(name());
    });

    it('does not replace a field while the user types into it', async () => {
        const { shown, ui } = await open({ preset: 'pdf' });
        ui.showAll();
        const engine = ui.control('PDF program');
        engine.focus();

        // The plan no longer adds the program once the preset names one.
        type(engine, 'xelatex');
        await jest.advanceTimersByTimeAsync(1000);

        expect(engine.isConnected).toBe(true);
        expect(shown.activeElement).toBe(engine);
        expect(ui.command()).toContain('--pdf-engine=xelatex');
    });

    it('keeps the focus in the bar of presets when it shows that there are changes', async () => {
        const own = { id: 'report', name: 'Report', type: 'pandoc' as const, extension: '.docx', from: 'markdown', to: 'docx' };
        const { shown, ui } = await open({ preset: 'report', settings: { profiles: [own, ...DEFAULT_EXPORT_PROFILES] } });
        const presets = () => ui.control<HTMLSelectElement>('Preset');
        const first = presets();
        first.focus();

        ui.toggle('Table of contents');

        expect(ui.button('Save')).toBeDefined();
        expect(presets()).not.toBe(first);
        expect(shown.activeElement).toBe(presets());
    });
});
