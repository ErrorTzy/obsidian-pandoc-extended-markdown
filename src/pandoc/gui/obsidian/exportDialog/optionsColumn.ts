import { presetRows, templateVariableNames, unknownOptionMessage, validateOptionRow } from '../../../core';
import { createButton, showProblems } from '../modals/controls';
import { refreshTemplateDisplays } from '../modals/PandocTemplateValueInput';
import { PdfWarnings } from '../modals/PdfWarnings';
import { AllOptions, createAllOptionsState } from './allOptions';
import { keepFocus } from './elements';
import { PresetBar } from './presetBar';
import { SimpleOptions } from './simpleOptions';
import type { CitationPlan, PdfPlan, ValidationIssue } from '../../../core';
import type { ExportDialog, ExportDialogPart, PresetEditorDialog } from './dialog';

type View = 'simple' | 'all';

export interface OptionsColumnConfig {
    onViewChange?: () => void;
    /** For dialogs with a preview which can be hidden. */
    showPreview?: () => void;
}

/** The options of the export, as a few plain ones or as all of Pandoc. Both views change the same preset. */
export class OptionsColumn implements ExportDialogPart {
    readonly element: HTMLElement;
    /** They are above the options of both views, and do not scroll with them. */
    private readonly warnings: PdfWarnings;
    private readonly dialog: ExportDialog | PresetEditorDialog;
    private readonly config: OptionsColumnConfig;
    private readonly folds = new Map<string, boolean>();
    private allState = createAllOptionsState(this.folds);
    private readonly headPresetsEl: HTMLElement;
    private readonly issuesEl: HTMLElement;
    private readonly bodyEl: HTMLElement;
    private readonly headEl: HTMLElement;
    private readonly switcherEl: HTMLElement;
    private readonly viewButtons: Record<View, HTMLElement>;
    private readonly countEl: HTMLElement;
    private chosenView: View = 'simple';
    /** The preset whose options were drawn last. */
    private shownPreset = '';
    /** The type of file and the view for which the options were drawn last. */
    private shown = '';
    private simple?: SimpleOptions;
    private all?: AllOptions;
    private presetBar?: PresetBar;
    private pdfPlan?: PdfPlan;
    private citationPlan?: CitationPlan;

    constructor(parent: HTMLElement, dialog: ExportDialog | PresetEditorDialog, config: OptionsColumnConfig = {}) {
        this.dialog = dialog;
        this.config = config;
        this.element = parent.createDiv({ cls: 'pem-export-options' });
        const head = this.element.createDiv({ cls: 'pem-export-options-head' });
        this.headEl = head;
        this.switcherEl = head.createDiv({ cls: 'pem-export-views', attr: { role: 'group', 'aria-label': 'Options' } });
        this.viewButtons = {
            simple: createButton(this.switcherEl, 'Simple', () => this.showView('simple')),
            all: createButton(this.switcherEl, 'All options', () => this.showView('all'))
        };
        this.viewButtons.all.removeAttribute('aria-label');
        this.countEl = this.viewButtons.all.createSpan({ cls: 'pem-export-count' });
        this.headPresetsEl = head.createDiv({ cls: 'pem-export-head-presets' });
        if (config.showPreview) {
            createButton(head, 'Show preview', config.showPreview).addClass('pem-export-show-preview');
        }
        this.warnings = new PdfWarnings(
            this.element.createDiv({ cls: 'pem-export-warnings' }),
            action => dialog.kind === 'export' && dialog.solve(action)
        );
        this.issuesEl = this.element.createDiv({ cls: 'pem-export-issues' });
        this.bodyEl = this.element.createDiv({ cls: 'pem-export-options-body' });
    }

    /** Draws the options anew, for another preset or after a change of several values. */
    render(): void {
        keepFocus(this.element, () => {
            const { dialog } = this;
            const presetId = dialog.controller.presets.selectedDraft().id;
            // What was opened or half typed belongs to another preset.
            if (presetId !== this.shownPreset) {
                const { page, query } = this.allState;
                this.allState = { ...createAllOptionsState(this.folds), page, query };
            }
            this.shownPreset = presetId;
            const shown = `${dialog.controller.fileType().id} ${this.view}`;
            // Other options start at their top.
            const scrollTop = shown === this.shown ? this.bodyEl.scrollTop : 0;
            this.shown = shown;
            this.bodyEl.empty();
            this.headPresetsEl.empty();
            this.simple = undefined;
            this.all = undefined;
            if (this.view === 'simple') {
                this.simple = new SimpleOptions(this.bodyEl, {
                    dialog,
                    folds: this.folds,
                    commandNote: this.commandNote(),
                    renderPresets: container => {
                        if (dialog.kind === 'export') this.presetBar = new PresetBar(container, dialog);
                    }
                });
                this.simple.showPlans(this.pdfPlan, this.citationPlan);
            } else {
                if (dialog.kind === 'export') this.presetBar = new PresetBar(this.headPresetsEl, dialog);
                this.all = new AllOptions(this.bodyEl, dialog, this.allState, this.commandNote());
            }
            this.bodyEl.scrollTop = scrollTop;
        });
        this.element.classList.toggle('shows-all', this.view === 'all');
        this.viewButtons.simple.setAttribute('aria-pressed', String(this.view === 'simple'));
        this.viewButtons.all.setAttribute('aria-pressed', String(this.view === 'all'));
        this.updateHead();
    }

    update(): void {
        this.simple?.update();
        this.all?.update();
        this.presetBar?.update();
        this.updateHead();
        refreshTemplateDisplays(this.bodyEl);
    }

    showPlans(pdfPlan: PdfPlan | undefined, citationPlan: CitationPlan | undefined): void {
        this.pdfPlan = pdfPlan;
        this.citationPlan = citationPlan;
        this.warnings.show(pdfPlan);
        this.simple?.showPlans(pdfPlan, citationPlan);
        this.update();
    }

    showsAll(): boolean {
        return this.view === 'all';
    }

    showOption(id: string): void {
        this.showView('all');
        this.all?.showOption(id);
    }

    openFonts(): void {
        this.showView('simple');
        this.simple?.openFonts();
    }

    /** Returns false if the note has no citations which are formatted. */
    openStyles(): boolean {
        this.showView('simple');
        return this.simple?.openStyles() ?? false;
    }

    private showView(view: View): void {
        if (this.view === view) return;
        this.chosenView = view;
        this.config.onViewChange?.();
        this.render();
    }

    private updateHead(): void {
        const { controller } = this.dialog;
        const issues = controller.presetIssues();
        const errors = issues.filter(({ severity }) => severity === 'error').length;
        this.switcherEl.classList.toggle('is-hidden', !this.hasOptions());
        // Without the switch, only the preview button of the export dialog is left there.
        this.headEl.classList.toggle('is-hidden', !this.hasOptions() && !this.config.showPreview);
        this.countEl.setText(errors > 0 ? `${errors} to correct` : '');
        this.countEl.classList.toggle('is-error', errors > 0);
        showProblems(this.issuesEl, this.view === 'all' ? this.withoutShownIssues(issues) : issues);
    }

    /** A command of the user has no options which the plugin knows. */
    private hasOptions(): boolean {
        return this.dialog.controller.presets.selectedDraft().type === 'pandoc';
    }

    private get view(): View {
        return this.hasOptions() ? this.chosenView : 'simple';
    }

    private commandNote(): string | undefined {
        const { dialog } = this;
        return dialog.kind === 'presets' ?
            `An example for the note “${dialog.noteName}”. An export adds what its note needs, such as fonts.` :
            undefined;
    }

    /** “All options” shows most problems at the option which has them. */
    private withoutShownIssues(issues: ValidationIssue[]): ValidationIssue[] {
        const { catalog, controller } = this.dialog;
        const names = templateVariableNames(this.dialog.getTemplateContext());
        const rows = presetRows(controller.presets.selectedDraft(), catalog);
        const shown = [
            ...rows.flatMap(row => validateOptionRow(row, catalog, names)).map(({ message }) => message),
            ...rows.map(({ key }) => unknownOptionMessage(key))
        ];
        return issues.filter(({ message }) => !shown.includes(message));
    }
}
