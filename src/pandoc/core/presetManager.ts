import { sortIndependentRows } from './options/rowOrder';
import { uniqueId, uniqueName } from './presetNames';
import { compileProfileDraft, createProfileDraft } from './profileDraft';
import { DEFAULT_EXPORT_PROFILES } from './settings/defaultProfiles';
import { validateProfileDraft, validateProfileDraftNames } from './validation';
import type { ExportProfile } from './export/types';
import type { PandocOptionCatalog, ProfileDraft, ValidationIssue } from './types';

interface PresetEntry {
    draft: ProfileDraft;
    /** A new preset has none. */
    savedDraft?: ProfileDraft;
    deleted: boolean;
    /** Is set for a built-in preset which the user has deleted, and which is only used in this dialog. */
    borrowedDraft?: ProfileDraft;
}

/** Edits the presets of one dialog. “Preset” is what the UI calls an export profile. */
export class PandocPresetManager {
    private entries: PresetEntry[];
    private selectedId: string;

    /** There must be at least one profile, as in the normalized settings. */
    constructor(profiles: ExportProfile[]) {
        this.entries = profiles.map(createSavedEntry);
        this.selectedId = profiles[0].id;
    }

    visibleDrafts(): ProfileDraft[] {
        return this.entries
            .filter(entry => !entry.deleted)
            .map(entry => entry.draft);
    }

    selectedDraft(): ProfileDraft {
        return this.selectedEntry().draft;
    }

    select(id: string): void {
        if (this.visibleDrafts().some(draft => draft.id === id)) {
            this.selectedId = id;
        }
    }

    /** Adds a preset which starts as a copy of a built-in one, as that is what its type of file needs. */
    addPreset(builtInId: string): ProfileDraft {
        const name = this.freeName('New preset');
        const draft = { ...createBuiltInDraft(builtInId)!, id: uniqueId(name, this.takenIds()), name };
        this.entries.push({ draft, deleted: false });
        this.selectedId = draft.id;
        return draft;
    }

    /** Selects a built-in preset, also one which was deleted. It only comes back if the user saves it. */
    borrowBuiltIn(id: string): void {
        if (!this.visibleDrafts().some(draft => draft.id === id)) {
            const profile = findBuiltInProfile(id);
            if (!profile) return;
            const draft = createProfileDraft(profile);
            draft.name = uniqueName(draft.name, this.visibleDrafts().map(({ name }) => name));
            this.entries = this.entries.filter(entry => entry.draft.id !== id);
            this.entries.push({ draft, borrowedDraft: copyDraft(draft), deleted: false });
        }
        this.selectedId = id;
    }

    /** Makes a new preset of the selected one, which loses its unsaved changes if `movesChanges` is set. */
    copySelected(name: string, movesChanges = false): void {
        const { draft } = this.selectedEntry();
        const copy = { ...copyDraft(draft), id: uniqueId(name, this.takenIds()), name: this.freeName(name) };
        if (movesChanges) this.resetSelected();
        this.entries.push({ draft: copy, deleted: false });
        this.selectedId = copy.id;
    }

    /** Gives the preset another name at once. Its other changes stay unsaved. */
    renameSelected(name: string): void {
        const { draft, savedDraft } = this.selectedEntry();
        draft.name = name.trim();
        if (savedDraft) savedDraft.name = draft.name;
    }

    /** The name itself, or with a number if another preset has it. */
    freeName(name: string): string {
        return uniqueName(name.trim(), this.visibleDrafts().map(draft => draft.name));
    }

    deleteSelected(): boolean {
        if (!this.canDeleteSelected()) return false;
        const entry = this.selectedEntry();
        if (entry.savedDraft) {
            entry.deleted = true;
        } else {
            this.entries.splice(this.entries.indexOf(entry), 1);
        }
        this.selectedId = this.visibleDrafts()[0].id;
        return true;
    }

    /** The saved presets which are only gone once the deletion is saved. */
    deletedDrafts(): ProfileDraft[] {
        return this.entries.filter(({ deleted }) => deleted).map(({ draft }) => draft);
    }

    /** Takes back a deletion which is not saved, and selects the preset. */
    undelete(id: string): void {
        const entry = this.entries.find(({ draft }) => draft.id === id);
        if (!entry) return;
        entry.deleted = false;
        entry.draft.name = this.visibleDrafts().some(({ id: other, name }) => other !== id && name === entry.draft.name) ?
            this.freeName(entry.draft.name) :
            entry.draft.name;
        this.selectedId = id;
    }

    /** Drops the unsaved changes. */
    resetSelected(): void {
        const entry = this.selectedEntry();
        const original = entry.savedDraft ?? entry.borrowedDraft;
        if (original) entry.draft = copyDraft(original);
    }

    /** Makes a built-in preset what it was at first. */
    restoreSelected(): void {
        const entry = this.selectedEntry();
        entry.draft = createBuiltInDraft(entry.draft.id) ?? entry.draft;
    }

    canResetSelected(): boolean {
        const { draft, savedDraft, borrowedDraft } = this.selectedEntry();
        const original = savedDraft ?? borrowedDraft;
        return original !== undefined && !sameDraft(draft, original);
    }

    canDeleteSelected(): boolean {
        return this.visibleDrafts().length > 1;
    }

    canRestoreSelected(): boolean {
        const draft = this.selectedDraft();
        const builtIn = createBuiltInDraft(draft.id);
        return builtIn !== undefined && !sameDraft(draft, builtIn);
    }

    /** Whether the selected preset is saved as it comes with the plugin. Unsaved changes do not count. */
    selectedIsOriginal(): boolean {
        const { savedDraft, borrowedDraft } = this.selectedEntry();
        const saved = savedDraft ?? borrowedDraft;
        const builtIn = createBuiltInDraft(this.selectedId);
        return saved !== undefined && builtIn !== undefined &&
            sameDraft({ ...saved, name: '' }, { ...builtIn, name: '' });
    }

    selectedIsBuiltIn(): boolean {
        return findBuiltInProfile(this.selectedId) !== undefined;
    }

    /** Whether a preset is new or has changes which are not saved. */
    isUnsaved(id: string): boolean {
        return this.unsavedDrafts().some(draft => draft.id === id);
    }

    /** The names of the presets with changes which are not saved, also of new and deleted ones. */
    unsavedNames(): string[] {
        return this.entries.filter(isUnsaved).map(({ draft, savedDraft }) => savedDraft?.name ?? draft.name);
    }

    canAddBuiltIns(): boolean {
        return this.missingBuiltIns().length > 0;
    }

    /** Brings back the built-in presets which were deleted, selects the first one, and returns their names. */
    addBuiltIns(): string[] {
        const missing = this.missingBuiltIns();
        for (const profile of missing) {
            const draft = createProfileDraft(profile);
            draft.name = uniqueName(draft.name, this.visibleDrafts().map(({ name }) => name));
            const deletedEntry = this.entries.find(entry => entry.draft.id === draft.id);
            if (deletedEntry) Object.assign(deletedEntry, { draft, deleted: false });
            else this.entries.push({ draft, deleted: false });
        }
        if (missing.length > 0) this.selectedId = missing[0].id;
        return missing.map(({ name }) => name);
    }

    selectedIsSaved(): boolean {
        return this.selectedEntry().savedDraft !== undefined;
    }

    validateSelected(catalog: PandocOptionCatalog, variableNames: string[]): ValidationIssue[] {
        return [
            ...validateProfileDraftNames(this.visibleDrafts()),
            ...validateProfileDraft(this.selectedDraft(), catalog, variableNames)
        ];
    }

    /** Finds the problems which keep the unsaved changes from being saved. */
    validateUnsaved(catalog: PandocOptionCatalog, variableNames: string[]): ValidationIssue[] {
        return [
            ...validateProfileDraftNames(this.visibleDrafts()),
            ...this.unsavedDrafts().flatMap(draft => validateNamedDraft(draft, catalog, variableNames))
        ];
    }

    /** Saves the selected preset, and returns all presets as they are saved now. */
    saveSelected(catalog: PandocOptionCatalog): ExportProfile[] {
        const entry = this.selectedEntry();
        Object.assign(entry, { borrowedDraft: undefined }, createSavedEntry(compilePreset(entry.draft, catalog)));
        return this.savedProfiles(catalog);
    }

    /** Returns the saved presets without the deleted ones; other unsaved changes stay unsaved. */
    saveDeletions(catalog: PandocOptionCatalog): ExportProfile[] {
        this.entries = this.entries.filter(entry => !entry.deleted);
        return this.savedProfiles(catalog);
    }

    saveAll(catalog: PandocOptionCatalog): ExportProfile[] {
        const profiles = this.entries
            .filter(entry => !entry.deleted && !(entry.borrowedDraft && !isUnsaved(entry)))
            .map(({ draft }) => compilePreset(draft, catalog));
        this.entries = profiles.map(createSavedEntry);
        return profiles;
    }

    /** Puts the changed and new presets into `profiles`, which can be newer than those of the dialog. */
    saveUnsavedInto(profiles: ExportProfile[], catalog: PandocOptionCatalog): ExportProfile[] {
        const merged = new Map(profiles.map(profile => [profile.id, profile]));
        for (const draft of this.unsavedDrafts()) merged.set(draft.id, compilePreset(draft, catalog));
        return Array.from(merged.values());
    }

    /** The presets as they are saved, also those whose deletion is not saved yet. */
    savedProfiles(catalog: PandocOptionCatalog): ExportProfile[] {
        return this.entries.flatMap(({ savedDraft }) =>
            savedDraft ? [compilePreset(savedDraft, catalog)] : []);
    }

    private unsavedDrafts(): ProfileDraft[] {
        return this.entries.filter(entry => !entry.deleted && isUnsaved(entry)).map(({ draft }) => draft);
    }

    private missingBuiltIns(): ExportProfile[] {
        const ids = this.visibleDrafts().map(({ id }) => id);
        return DEFAULT_EXPORT_PROFILES.filter(({ id }) => !ids.includes(id));
    }

    private takenIds(): string[] {
        return [...this.entries.map(entry => entry.draft.id), ...DEFAULT_EXPORT_PROFILES.map(({ id }) => id)];
    }

    private selectedEntry(): PresetEntry {
        return this.entries.find(entry => !entry.deleted && entry.draft.id === this.selectedId)!;
    }
}

function isUnsaved({ draft, savedDraft, borrowedDraft, deleted }: PresetEntry): boolean {
    const original = savedDraft ?? borrowedDraft;
    return deleted || !original || !sameDraft(withoutEmptyRows(draft), withoutEmptyRows(original));
}

/** A row without an option does nothing. */
function withoutEmptyRows(draft: ProfileDraft): ProfileDraft {
    return { ...draft, optionRows: draft.optionRows.filter(({ key }) => key.trim()) };
}

/** For several presets at once, where the user has to know which one has the problem. */
function validateNamedDraft(
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    variableNames: string[]
): ValidationIssue[] {
    return validateProfileDraft(draft, catalog, variableNames)
        .map(issue => ({ ...issue, message: `${draft.name.trim() || 'Preset'}: ${issue.message}` }));
}

function createSavedEntry(profile: ExportProfile): PresetEntry {
    return {
        draft: createProfileDraft(profile),
        savedDraft: createProfileDraft(profile),
        deleted: false
    };
}

/**
 * An unchanged built-in preset stays exactly as it is. Compiling its draft would move `--metadata`
 * out of its `extraArgs`, and “Restore built-in version” would then take it for a changed one.
 */
function compilePreset(draft: ProfileDraft, catalog: PandocOptionCatalog): ExportProfile {
    const builtIn = findBuiltInProfile(draft.id);

    return builtIn && sameDraft(draft, createProfileDraft(builtIn)) ?
        clone(builtIn) :
        compileProfileDraft(draft, catalog);
}

function createBuiltInDraft(id: string): ProfileDraft | undefined {
    const profile = findBuiltInProfile(id);
    return profile && createProfileDraft(profile);
}

function findBuiltInProfile(id: string): ExportProfile | undefined {
    return DEFAULT_EXPORT_PROFILES.find(profile => profile.id === id);
}

/** Keeps fields without a value, so that the order of the fields stays the same. */
function copyDraft(draft: ProfileDraft): ProfileDraft {
    return { ...draft, optionRows: draft.optionRows.map(row => ({ ...row })) };
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/** An option which was taken out and put back is at the end of the rows, but the command does the same. */
function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
    const [textA, textB] = [a, b].map(draft => JSON.stringify({ ...draft, optionRows: sortIndependentRows(draft.optionRows) }));
    return textA === textB;
}
