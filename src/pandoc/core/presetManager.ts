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
            ...drafts.flatMap(draft => validateProfileDraft(draft, catalog, variableNames))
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

    private selectedEntry(): PresetEntry {
        return this.entries.find(entry => !entry.deleted && entry.draft.id === this.selectedId)!;
    }

    /** Includes the presets whose deletion is not saved yet. */
    private compileSavedProfiles(catalog: PandocOptionCatalog): ExportProfile[] {
        return this.entries.flatMap(({ savedDraft }) =>
            savedDraft ? [compilePreset(savedDraft, catalog)] : []);
    }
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
 * out of its `extraArgs`, and “Restore preset” would then take it for a changed one.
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
