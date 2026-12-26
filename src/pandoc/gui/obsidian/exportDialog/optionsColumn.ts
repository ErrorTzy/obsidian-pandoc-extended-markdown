import { presetRows, templateVariableNames, validateOptionRow } from '../../../core';
import { createButton, showProblems } from '../modals/controls';
import { refreshTemplateDisplays } from '../modals/PandocTemplateValueInput';
import { PdfWarnings } from '../modals/PdfWarnings';
import { AllOptions, createAllOptionsState } from './allOptions';
import { keepFocus } from './elements';
import { PresetBar } from './presetBar';
import { SimpleOptions } from './simpleOptions';
import type { CitationPlan, PdfPlan, ValidationIssue } from '../../../core';
import type { ExportDialog, ExportDialogPart } from './dialog';

type View = 'simple' | 'all';

/** The options of the export, as a few plain ones or as all of Pandoc. Both views change the same preset. */
export class OptionsColumn implements ExportDialogPart {
    readonly element: HTMLElement;
    /** They are above the options of both views, and do not scroll with them. */
    private readonly warnings: PdfWarnings;
    private readonly dialog: ExportDialog;
    private readonly onViewChange: () => void;
    private readonly folds = new Map<string, boolean>();
    private readonly allState = createAllOptionsState(this.folds);
    private readonly headPresetsEl: HTMLElement;
    private readonly showPreviewButton: HTMLElement;
    private readonly issuesEl: HTMLElement;
    private readonly bodyEl: HTMLElement;
    private readonly viewButtons: Record<View, HTMLElement>;
    private readonly countEl: HTMLElement;
    private view: View = 'simple';
    /** The type of file and the view for which the options were drawn last. */
    private shown = '';
    private simple?: SimpleOptions;
    private all?: AllOptions;
    private presetBar?: PresetBar;
    private plan?: PdfPlan;
    private citations?: CitationPlan;

    constructor(parent: HTMLElement, dialog: ExportDialog, config: { onViewChange: () => void; showPreview: () => void }) {
        this.dialog = dialog;
        this.onViewChange = config.onViewChange;
        this.element = parent.createDiv({ cls: 'pem-export-options' });
        const head = this.element.createDiv({ cls: 'pem-export-options-head' });
        const switcher = head.createDiv({ cls: 'pem-export-views', attr: { role: 'group', 'aria-label': 'Options' } });
        this.viewButtons = {
            simple: createButton(switcher, 'Simple', () => this.showView('simple')),
            all: createButton(switcher, 'All options', () => this.showView('all'))
        };
        this.viewButtons.all.removeAttribute('aria-label');
        this.countEl = this.viewButtons.all.createSpan({ cls: 'pem-export-count' });
        this.headPresetsEl = head.createDiv({ cls: 'pem-export-head-presets' });
        this.showPreviewButton = createButton(head, 'Show preview', config.showPreview);
        this.showPreviewButton.addClass('pem-export-show-preview');
        this.warnings = new PdfWarnings(this.element.createDiv({ cls: 'pem-export-warnings' }), dialog.solve);
        this.issuesEl = this.element.createDiv({ cls: 'pem-export-issues' });
        this.bodyEl = this.element.createDiv({ cls: 'pem-export-options-body' });
    }

    /** Draws the options anew, for another preset or after a change of several values. */
    render(): void {
        keepFocus(this.element, () => {
            const shown = `${this.dialog.controller.fileType().id} ${this.view}`;
            // Other options start at their top.
            const scrollTop = shown === this.shown ? this.bodyEl.scrollTop : 0;
            this.shown = shown;
            this.bodyEl.empty();
            this.headPresetsEl.empty();
            this.simple = undefined;
            this.all = undefined;
            if (this.view === 'simple') {
                this.simple = new SimpleOptions(this.bodyEl, {
                    dialog: this.dialog,
                    folds: this.folds,
                    renderPresets: container => {
                        this.presetBar = new PresetBar(container, this.dialog);
                    }
                });
                this.simple.showPlans(this.plan, this.citations);
            } else {
                this.presetBar = new PresetBar(this.headPresetsEl, this.dialog);
                this.all = new AllOptions(this.bodyEl, this.dialog, this.allState);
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

    showPlans(plan: PdfPlan | undefined, citations: CitationPlan | undefined): void {
        this.plan = plan;
        this.citations = citations;
        this.warnings.show(plan);
        this.simple?.showPlans(plan, citations);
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
        this.view = view;
        this.onViewChange();
        this.render();
    }

    private updateHead(): void {
        const { controller } = this.dialog;
        const draft = controller.presets.selectedDraft();
        const issues = controller.presetIssues();
        const errors = issues.filter(({ severity }) => severity === 'error').length;
        // A command of the user has no options which the plugin knows.
        const hasOptions = draft.type === 'pandoc';
        this.viewButtons.all.classList.toggle('is-hidden', !hasOptions);
        this.countEl.setText(errors > 0 ? `${errors} to correct` : '');
        this.countEl.classList.toggle('is-error', errors > 0);
        showProblems(this.issuesEl, this.view === 'all' ? this.withoutShownIssues(issues) : issues);
    }

    /** “All options” shows most problems at the option which has them. */
    private withoutShownIssues(issues: ValidationIssue[]): ValidationIssue[] {
        const { catalog, controller } = this.dialog;
        const names = templateVariableNames(this.dialog.getTemplateContext());
        const rows = presetRows(controller.presets.selectedDraft(), catalog);
        const shown = [
            ...rows.flatMap(row => validateOptionRow(row, catalog, names)).map(({ message }) => message),
            ...rows.map(({ key }) => `Unknown Pandoc option "${key}".`)
        ];
        return issues.filter(({ message }) => !shown.includes(message));
    }
}
