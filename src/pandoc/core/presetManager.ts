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

    addPreset(): ProfileDraft {
        const name = uniqueName('New preset', this.visibleDrafts().map(draft => draft.name));
        const draft = createProfileDraft({
            id: uniqueId(slugifyName(name), this.entries.map(entry => entry.draft.id)),
            name,
            type: 'pandoc',
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: true
        });
        this.entries.push({ draft, deleted: false });
        this.selectedId = draft.id;
        return draft;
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

    /** Drops the unsaved changes. */
    resetSelected(): void {
        const entry = this.selectedEntry();
        if (entry.savedDraft) entry.draft = clone(entry.savedDraft);
    }

    /** Makes a built-in preset what it was at first. */
    restoreSelected(): void {
        const entry = this.selectedEntry();
        entry.draft = createBuiltInDraft(entry.draft.id) ?? entry.draft;
    }

    canResetSelected(): boolean {
        const { draft, savedDraft } = this.selectedEntry();
        return savedDraft !== undefined && !sameDraft(draft, savedDraft);
    }

    canDeleteSelected(): boolean {
        return this.visibleDrafts().length > 1;
    }

    canRestoreSelected(): boolean {
        const draft = this.selectedDraft();
        const builtIn = createBuiltInDraft(draft.id);
        return builtIn !== undefined && !sameDraft(draft, builtIn);
    }

    selectedIsBuiltIn(): boolean {
        return findBuiltInProfile(this.selectedId) !== undefined;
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

    validateAll(catalog: PandocOptionCatalog, variableNames: string[]): ValidationIssue[] {
        const drafts = this.visibleDrafts();
        return [
            ...validateProfileDraftNames(drafts),
            ...drafts.flatMap(draft => validateNamedDraft(draft, catalog, variableNames))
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
        Object.assign(entry, createSavedEntry(compilePreset(entry.draft, catalog)));
        return this.compileSavedProfiles(catalog);
    }

    /** Returns the saved presets without the deleted ones; other unsaved changes stay unsaved. */
    saveDeletions(catalog: PandocOptionCatalog): ExportProfile[] {
        this.entries = this.entries.filter(entry => !entry.deleted);
        return this.compileSavedProfiles(catalog);
    }

    saveAll(catalog: PandocOptionCatalog): ExportProfile[] {
        const profiles = this.visibleDrafts().map(draft => compilePreset(draft, catalog));
        this.entries = profiles.map(createSavedEntry);
        return profiles;
    }

    /** Puts the changed and new presets into `profiles`, which can be newer than those of the dialog. */
    saveUnsavedInto(profiles: ExportProfile[], catalog: PandocOptionCatalog): ExportProfile[] {
        const merged = new Map(profiles.map(profile => [profile.id, profile]));
        for (const draft of this.unsavedDrafts()) merged.set(draft.id, compilePreset(draft, catalog));
        return Array.from(merged.values());
    }

    private unsavedDrafts(): ProfileDraft[] {
        return this.entries.filter(entry => !entry.deleted && isUnsaved(entry)).map(({ draft }) => draft);
    }

    private missingBuiltIns(): ExportProfile[] {
        const ids = this.visibleDrafts().map(({ id }) => id);
        return DEFAULT_EXPORT_PROFILES.filter(({ id }) => !ids.includes(id));
    }

    private selectedEntry(): PresetEntry {
        return this.entries.find(entry => !entry.deleted && entry.draft.id === this.selectedId)!;
    }

    /** Includes the presets whose deletion is not saved yet. */
    private compileSavedProfiles(catalog: PandocOptionCatalog): ExportProfile[] {
        return this.entries.flatMap(({ savedDraft }) =>
            savedDraft ? [compilePreset(savedDraft, catalog)] : []);
    }
}

function isUnsaved({ draft, savedDraft, deleted }: PresetEntry): boolean {
    return deleted || !savedDraft || !sameDraft(withoutEmptyRows(draft), withoutEmptyRows(savedDraft));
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

function uniqueName(base: string, existing: string[]): string {
    const normalized = new Set(existing.map(name => name.trim().toLowerCase()));
    let candidate = base;
    let index = 2;
    while (normalized.has(candidate.toLowerCase())) {
        candidate = `${base} ${index}`;
        index += 1;
    }
    return candidate;
}

function uniqueId(base: string, existing: string[]): string {
    let candidate = base;
    let index = 2;
    while (existing.includes(candidate)) {
        candidate = `${base}-${index}`;
        index += 1;
    }
    return candidate;
}

function slugifyName(name: string): string {
    return name.trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}
