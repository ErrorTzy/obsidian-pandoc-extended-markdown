import type {
    AfterExport,
    ExportProfile,
    FontScript,
    OptionEntry,
    PandocExportController,
    PandocProblemAction,
    PdfFontLibrary
} from '../../../core';
import type { PandocCommandRowsHost } from '../modals/PandocCommandRows';
import type { CitationFiles } from '../workspace/citationFiles';

/** The export dialog, as its parts see it. `render` draws the left column anew, `onChange` updates it. */
export interface ExportDialog extends PandocCommandRowsHost {
    controller: PandocExportController;
    render: (previewDelayMs?: number) => void;
    entries: OptionEntry[];
    /** Such as `3.14`, if it is known. */
    pandocVersion?: string;
    fontLibrary: PdfFontLibrary;
    citationFiles: CitationFiles;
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
    /** Goes to an option of “All options”. */
    showOption: (id: string) => void;
}

/** A part of the dialog which shows the current state after a change of single values. */
export interface ExportDialogPart {
    update(): void;
}
