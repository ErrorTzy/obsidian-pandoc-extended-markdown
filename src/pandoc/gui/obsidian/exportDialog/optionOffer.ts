import {
    addPastedRows,
    describeRow,
    findEntry,
    findSimilarOption,
    parsePastedArguments,
    readEntryValue,
    templateVariableNames,
    validateOptionRow,
    valueText
} from '../../../core';
import { createButton } from '../modals/controls';
import type { PastedArguments, ProfileOptionRow } from '../../../core';
import type { OptionsDialog } from './dialog';

export interface OptionOfferConfig {
    dialog: OptionsDialog;
    /** What the user has typed or pasted into the search. */
    query: string;
    hasResults: boolean;
    /** Gets the rows which are now in the preset. */
    onDone: (rows: ProfileOptionRow[]) => void;
    onSuggest: (option: string) => void;
}

const FILES_HINT = 'The files and formats stay as they are. They are at the top of “In use”.';

/** Offers to set what was typed as a flag or pasted as a command. Returns whether there is something to offer. */
export function renderOffer(container: HTMLElement, config: OptionOfferConfig): boolean {
    const { dialog, query, hasResults } = config;
    if (!/(?:^|\s)-/.test(query)) return false;
    const { presets } = dialog.controller;
    const pasted = parsePastedArguments(query, dialog.catalog, {
        draft: presets.selectedDraft(),
        command: dialog.controller.commandLine()
    });
    if (!canSet(pasted, config)) {
        if (pasted.rows.length === 0 && pasted.skipped.length > 0) container.createEl('p', { cls: 'pem-export-note', text: FILES_HINT });
        else if (!hasResults) return renderSuggestion(container, pasted, config);
        return pasted.skipped.length > 0;
    }

    const box = container.createDiv({ cls: 'pem-export-offer' });
    const texts = box.createDiv({ cls: 'pem-export-offer-text' });
    texts.createDiv({ cls: 'pem-export-offer-title', text: offerTitle(pasted.rows, dialog) });
    for (const row of pasted.rows) {
        texts.createEl('code', { text: describeRow(row, dialog.catalog, dialog.getTemplateContext().variables) });
    }
    if (pasted.unknown.length > 0) {
        const names = pasted.unknown.map(({ key }) => key).join(', ');
        texts.createEl('p', {
            text: `Pandoc${dialog.pandocVersion ? ` ${dialog.pandocVersion}` : ''} does not know ${names}. ` +
                'It is kept as you typed it.'
        });
    }
    if (pasted.skipped.length > 0) texts.createEl('p', { text: FILES_HINT });
    createButton(box, pasted.rows.length > 1 ? 'Set them ↵' : 'Set it ↵', () => {
        const draft = dialog.controller.presets.selectedDraft();
        const before = new Set(draft.optionRows);
        addPastedRows(draft, pasted.rows, dialog.entries, dialog.catalog);
        config.onDone(draft.optionRows.filter(row => !before.has(row)));
    }, pasted.rows.length > 1 ? 'Set them' : 'Set it').addClass('mod-cta');
    renderSuggestion(container, pasted, config);
    return true;
}

/** An unfinished flag is only searched for, as Pandoc would not understand it. */
function canSet({ rows, unknown }: PastedArguments, { dialog, hasResults, query }: OptionOfferConfig): boolean {
    if (rows.length === 0) return false;
    if (rows.length === 1 && unknown.length === 1) return /[\s=]/.test(query.trim()) || !hasResults;
    const variables = templateVariableNames(dialog.getTemplateContext());
    return !rows.some(row => validateOptionRow(row, dialog.catalog, variables).some(({ severity }) => severity === 'error'));
}

function offerTitle(rows: ProfileOptionRow[], { catalog, entries }: OptionsDialog): string {
    if (rows.length > 1) return `Set ${rows.length} options`;
    const [row] = rows;
    const entry = findEntry(entries, catalog, row);
    if (!entry) return `Set ${row.key}`;
    const value = readEntryValue(entry, row);
    return `Set “${entry.name}”${value ? ` to ${valueText(entry.variable ?? entry.option, value)}` : ''}`;
}

function renderSuggestion(
    container: HTMLElement,
    { unknown }: PastedArguments,
    { dialog, onSuggest }: OptionOfferConfig
): boolean {
    const similar = unknown.length === 1 ? findSimilarOption(dialog.entries, unknown[0].key) : undefined;
    if (!similar) return false;
    const note = container.createEl('p', { cls: 'pem-export-note', text: `Did you mean “${similar.name}”? ` });
    const { value } = unknown[0];
    createButton(note, `Use ${similar.option}`, () => onSuggest(`${similar.option}${value ? `=${value}` : ''}`))
        .addClass('pem-export-text-button');
    return true;
}
