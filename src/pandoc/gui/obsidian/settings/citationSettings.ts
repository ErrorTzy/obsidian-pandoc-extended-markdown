import { Setting } from 'obsidian';

import { basename, BUNDLED_STYLES, CHINESE_STYLE_ID, PANDOC_STYLE } from '../../../core';
import { CitationStylePicker } from '../modals/CitationStylePicker';
import { createButton, createSelect } from '../modals/controls';
import { CitationFiles } from '../workspace/citationFiles';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

const NO_FILE = '';
/** As in the export dialog. */
const SOURCES_LABEL = 'Sources from';
/** What `defaultStyleFor` chooses, in words. */
const AUTOMATIC = `“${nameOfStyle(CHINESE_STYLE_ID)}” for notes in Chinese, and “${nameOfStyle(PANDOC_STYLE)}” for all others`;

/** The sources and the style of notes and presets which name none. */
export function renderCitationSettings(
    plugin: PandocExportPlugin,
    containerEl: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies
): void {
    const files = new CitationFiles(plugin, dependencies);
    const setting = new Setting(containerEl)
        .setName('Citations')
        .setDesc('For notes which cite sources. A note can name its own files in the properties “bibliography” and “csl”.');
    setting.settingEl.addClass('pem-pandoc-citation-settings');
    const controls = setting.settingEl.createDiv({ cls: 'pem-pandoc-citation-details' });

    const render = async (focused?: string): Promise<void> => {
        const { bibliography, style } = files.settings;
        const isGone = bibliography !== '' && !await dependencies.system.exists(files.toPath(bibliography));
        const entry = style ? await files.describeStyle(style) : { value: '', name: 'Automatic', trouble: undefined };
        controls.empty();
        renderSource(isGone);
        renderStyle(entry);
        if (focused) controls.querySelector<HTMLElement>(`[data-control="${focused}"]`)?.focus();
    };
    const change = async (...[settings]: Parameters<CitationFiles['change']>): Promise<void> => {
        await files.change(settings);
        await render('style' in settings ? 'style' : 'source');
    };

    const renderSource = (isGone: boolean): void => {
        const { bibliography } = files.settings;
        const row = createRow(controls, SOURCES_LABEL);
        const select = createSelect(row, [
            { value: NO_FILE, text: 'No file chosen' },
            ...(bibliography ? [{ value: bibliography, text: basename(bibliography) }] : [])
        ], { label: SOURCES_LABEL });
        select.value = bibliography;
        select.title = files.toPath(bibliography);
        select.setAttribute('data-control', 'source');
        select.onchange = () => void change({ bibliography: select.value });
        createButton(row, 'Browse…', () => void files.chooseSource().then(async source => {
            if (source !== undefined) await change({ bibliography: source });
        }), 'Browse for a file with sources');
        if (isGone) createTrouble(controls, `The file “${basename(bibliography)}” is gone.`);
    };
    const renderStyle = ({ name, trouble, value }: { name: string; trouble?: string; value: string }): void => {
        new CitationStylePicker(createRow(controls, 'Style'), {
            label: 'Style',
            files,
            style: { name, value },
            defaultStyle: '',
            language: 'en',
            automatic: AUTOMATIC,
            onChoose: style => void change({ style }),
            onFilesChange: () => void render('style')
        });
        if (trouble) createTrouble(controls, trouble);
        if (!value) controls.createEl('p', { cls: 'pem-pandoc-citation-note', text: `${AUTOMATIC}.` });
    };

    void render();
}

function nameOfStyle(id: string): string {
    return BUNDLED_STYLES.find(style => style.id === id)?.name ?? id;
}

function createRow(container: HTMLElement, label: string): HTMLElement {
    const row = container.createDiv({ cls: 'pem-pandoc-citation-row' });
    row.createSpan({ cls: 'pem-pandoc-citation-label', text: label });
    return row.createDiv({ cls: 'pem-pandoc-citation-control' });
}

function createTrouble(container: HTMLElement, text: string): void {
    container.createDiv({ cls: 'pem-pandoc-citation-trouble', text });
}
