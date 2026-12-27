import type {
    AfterExport,
    ExportProfile,
    FontScript,
    OptionEntry,
    PandocExportController,
    PandocProblemAction,
    PdfFontLibrary
} from '../../../core';
import type { PandocValueHost } from '../modals/PandocCommandValueControls';
import type { CitationFiles } from '../workspace/citationFiles';

/**
 * A dialog with the options of a preset, as its parts see it. `render` draws the options anew, `onChange`
 * updates them. Call `render()` after rows were added, removed or replaced, and `onChange()` after a
 * value has changed: the parts know a row by its object, and one which is drawn keeps the rows it had.
 */
export interface OptionsDialog extends PandocValueHost {
    controller: PandocExportController;
    render: (previewDelayMs?: number) => void;
    entries: OptionEntry[];
    /** Such as `3.14`, if it is known. */
    pandocVersion?: string;
    citationFiles: CitationFiles;
    /** Goes to an option of “All options”. */
    showOption: (id: string) => void;
}

/** Exports one note. */
export interface ExportDialog extends OptionsDialog {
    kind: 'export';
    fontLibrary: PdfFontLibrary;
    /** What happens after an export, unless the preset says something else. */
    getAfterExport: () => AfterExport;
    setAfterExport: (value: AfterExport) => void;
    writePresets: (profiles: ExportProfile[]) => Promise<void>;
    /** Does what the user has chosen about a problem or a warning. */
    solve: (action: PandocProblemAction) => void;
    chooseFont: (script: FontScript, family: string) => void;
    /** Asks whether to delete the selected preset. */
    confirmDeletion: () => Promise<boolean>;
    /** Opens the editor of all presets. */
    managePresets: () => void;
}

/** Edits all presets, for no note in particular. */
export interface PresetEditorDialog extends OptionsDialog {
    kind: 'presets';
    /** The note whose names and folders are shown as examples. */
    noteName: string;
}

/** A part of the dialog which shows the current state after a change of single values. */
export interface ExportDialogPart {
    update(): void;
}
