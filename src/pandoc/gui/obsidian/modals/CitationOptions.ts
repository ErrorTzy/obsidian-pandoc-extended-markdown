import { Setting } from 'obsidian';

import { basename } from '../../../core';
import { CitationStylePicker } from './CitationStylePicker';
import { createButton, createSelect } from './controls';
import type { CitationChange, CitationPlan, CitationSource } from '../../../core';
import type { CitationFiles } from '../workspace/citationFiles';

export interface CitationOptionsConfig {
    files: CitationFiles;
    /** Is called with what the user wants for this export. It is empty if only the settings have changed. */
    onChange: (change: CitationChange) => void;
}

const ORIGINS = { note: 'from the note', preset: 'this preset', settings: 'settings' };
/** Values of the list of sources which are no paths. */
const CURRENT = 'current';
const BROWSE = 'browse';
const MAX_LISTED = 5;

/** Shows what an export does with the citations of a note, or nothing if it has none. */
export class CitationOptions {
    private readonly container: HTMLElement;
    private readonly config: CitationOptionsConfig;
    private picker?: CitationStylePicker;
    private shown = '';

    constructor(parent: HTMLElement, config: CitationOptionsConfig) {
        this.container = parent.createDiv({ cls: 'pem-pandoc-citations' });
        this.config = config;
    }

    show(plan: CitationPlan | undefined): void {
        const key = JSON.stringify(plan) ?? '';
        // A picker which is open should stay so.
        if (key === this.shown) return;
        this.shown = key;
        const focused = this.focusedControl();
        this.container.empty();
        this.picker = undefined;
        if (!plan) return;

        if (plan.sources.length === 0) this.renderUnknownSources(plan);
        if (plan.sources.length > 0 || plan.isOn) this.renderSwitch(plan);
        if (plan.isOn) this.renderDetails(plan);
        if (focused) this.container.querySelector<HTMLElement>(`[data-control="${focused}"]`)?.focus();
    }

    /** Opens the list of styles. Returns false if there is none. */
    openStyles(): boolean {
        this.picker?.open();
        return this.picker !== undefined;
    }

    private focusedControl(): string | null | undefined {
        const { activeElement } = this.container.ownerDocument;
        return this.container.contains(activeElement) ? activeElement?.getAttribute('data-control') : undefined;
    }

    private renderSwitch(plan: CitationPlan): void {
        const { controlEl } = new Setting(this.container)
            .setName('Citations')
            .setDesc(describeCitations(plan))
            .addToggle(toggle => toggle
                .setValue(plan.isOn)
                .onChange(isOn => this.config.onChange({ isOn })));
        const input = controlEl.querySelector('input');
        input?.setAttribute('aria-label', 'Citations');
        input?.setAttribute('data-control', 'switch');
    }

    private renderUnknownSources({ isOn, keys, suggestion }: CitationPlan): void {
        const setting = new Setting(this.container)
            .setName('Citations')
            .setDesc(`This note cites ${countSources(keys)}, but it does not say where they are listed. ` +
                (isOn ? 'Without a list, the file has question marks there.' :
                    `Without a list, they stay as written, such as ${exampleCitation(keys)}.`));
        setting.settingEl.addClass('pem-pandoc-citation-start');
        const buttons = setting.settingEl.createDiv({ cls: 'pem-pandoc-citation-buttons' });
        if (suggestion) {
            const button = createButton(buttons, `Use “${basename(suggestion)}”`, () =>
                this.rememberSource(this.config.files.toTemplate(suggestion)));
            button.addClass('mod-cta');
        }
        createButton(buttons, suggestion ? 'Choose another file…' : 'Choose a file…', () => void this.browse(true));
        setting.settingEl.createEl('p', {
            cls: 'pem-pandoc-citation-note',
            text: `${suggestion ? `“${basename(suggestion)}” was found in the vault. ` : ''}` +
                'Zotero and others can write such a file. It is then used for all notes which name none.'
        });
    }

    /** The first file is also for the next notes. */
    private rememberSource(bibliography: string): void {
        void this.config.files.change({ bibliography }).then(() => this.config.onChange({}));
    }

    private async browse(isFirst = false): Promise<void> {
        const source = await this.config.files.chooseSource();
        if (source === undefined) this.redraw();
        else if (isFirst) this.rememberSource(source);
        else this.config.onChange({ source });
    }

    /** Shows the current state again after a choice which was cancelled. */
    private redraw(): void {
        const select = this.container.querySelector('select');
        if (select) select.value = CURRENT;
    }

    private renderDetails(plan: CitationPlan): void {
        const details = this.container.createDiv({ cls: 'pem-pandoc-citation-details' });
        if (plan.sources.length > 0) this.renderSources(details, plan);
        this.renderSourceTrouble(details, plan);
        this.renderStyle(details, plan);
    }

    private renderSources(container: HTMLElement, { defaultSource, sources }: CitationPlan): void {
        const { files } = this.config;
        const row = this.renderRow(container, 'Sources from');
        const isDefaultUsed = defaultSource !== undefined &&
            sources.some(({ path }) => path !== undefined && files.toTemplate(path) === defaultSource);
        const select = createSelect(row, [
            { value: CURRENT, text: describeSources(sources) },
            ...(defaultSource && !isDefaultUsed ?
                [{ value: defaultSource, text: `${basename(defaultSource)} (${ORIGINS.settings})` }] :
                []),
            { value: BROWSE, text: 'Browse…' }
        ], { label: 'Sources from' });
        select.setAttribute('data-control', 'source');
        select.title = sources.map(({ name, path }) => path ?? name).join('\n');
        select.onchange = () => {
            if (select.value === BROWSE) void this.browse();
            else if (select.value !== CURRENT) this.config.onChange({ source: select.value });
        };
    }

    private renderSourceTrouble(container: HTMLElement, { missing, sources }: CitationPlan): void {
        const lost = sources.find(({ isMissing }) => isMissing);
        if (lost) {
            this.renderTrouble(container, `The file “${lost.name}” is gone.`, () => void this.findSource(lost));
            return;
        }
        if (missing.length === 0) return;
        const names = missing.slice(0, MAX_LISTED).map(key => `“${key}”`).join(', ') +
            (missing.length > MAX_LISTED ? `, and ${missing.length - MAX_LISTED} more` : '');
        const place = sources.length === 1 ? sourceName(sources[0]) : 'these files';
        const text = this.renderTrouble(
            container,
            `${names} ${missing.length === 1 ? 'is' : 'are'} not in ${place}. The file will say `
        );
        text.createEl('strong', { text: `${missing[0]}?` });
        text.appendText(` instead. Add the source${missing.length === 1 ? '' : 's'} to the list, or choose another file.`);
    }

    private async findSource({ origin }: CitationSource): Promise<void> {
        const { files, onChange } = this.config;
        const source = await files.chooseSource();
        if (source === undefined) return;
        if (origin === 'settings') this.rememberSource(source);
        else onChange({ source });
    }

    private renderStyle(container: HTMLElement, { defaultStyle, language, problem, style }: CitationPlan): void {
        const { files, onChange } = this.config;
        this.picker = new CitationStylePicker(this.renderRow(container, 'Style'), {
            label: 'Style',
            files,
            style,
            defaultStyle,
            language,
            onChoose: value => {
                if (value !== style.value) onChange({ style: value });
            },
            // The plan is made anew, as the export no longer uses the style which is shown.
            onFilesChange: () => onChange({})
        });
        if (style.origin === 'note') this.renderNote(container, 'The note names this style in its property “csl”.');
        if (problem?.id !== 'style-missing' && problem?.id !== 'style-invalid') return;
        this.renderTrouble(container, problem.title, () => void files.addStyle(style.value).then(value => {
            if (value !== undefined) onChange(style.origin === 'settings' ? {} : { style: value });
        }));
    }

    private renderRow(container: HTMLElement, label: string): HTMLElement {
        const row = container.createDiv({ cls: 'pem-pandoc-citation-row' });
        row.createSpan({ cls: 'pem-pandoc-citation-label', text: label });
        return row.createDiv({ cls: 'pem-pandoc-citation-control' });
    }

    /** Returns the element of the text. With `onFind` the user can look for a file which is gone. */
    private renderTrouble(container: HTMLElement, text: string, onFind?: () => void): HTMLElement {
        const element = container.createDiv({ cls: 'pem-pandoc-citation-trouble', attr: { role: 'status' } });
        const textEl = element.createSpan({ text });
        if (onFind) createButton(element, 'Find it…', onFind);
        return textEl;
    }

    private renderNote(container: HTMLElement, text: string): void {
        container.createEl('p', { cls: 'pem-pandoc-citation-note', text });
    }
}

function describeCitations({ isAutomatic, isOn, keys, sources }: CitationPlan): string {
    if (isOn) return `This note cites ${countSources(keys)}. The list of references goes to the end.`;
    const reason = isAutomatic ? '' : `None of them ${sources.length === 1 ? `is in ${sourceName(sources[0])}` : 'is listed'}. `;
    return `${reason}They stay as written, such as ${exampleCitation(keys)}.`;
}

function countSources(keys: string[]): string {
    if (keys.includes('*')) return 'all sources of a list';
    return keys.length === 1 ? '1 source' : `${keys.length} sources`;
}

function exampleCitation(keys: string[]): string {
    return `[@${keys[0]}]`;
}

function sourceName({ name, path }: CitationSource): string {
    return path === undefined ? name : `“${name}”`;
}

function describeSources(sources: CitationSource[]): string {
    const [first, ...others] = sources;
    const count = others.length > 0 ? ` and ${others.length} more` : '';
    return first.path === undefined ? `${first.name}${count}` : `${first.name}${count} (${ORIGINS[first.origin]})`;
}
