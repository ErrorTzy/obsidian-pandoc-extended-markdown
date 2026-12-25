import type { ExportProfile, PandocExportProfile } from './export/types';

export type OptionValueKind =
    | 'none'
    | 'string'
    | 'integer'
    | 'enum'
    | 'format'
    | 'file'
    | 'directory'
    | 'path'
    | 'pathList'
    | 'keyValue';

/** One of several types of values which an option takes, like `STYLE` or `FILE`. */
export interface OptionValueAlternative {
    /** The placeholder in the manual, or `ENUM` for the values which it lists. */
    id: string;
    label: string;
    valueKind: OptionValueKind;
    values?: string[];
}

export type OptionField =
    | 'from'
    | 'to'
    | 'output'
    | 'standalone'
    | 'resourcePath'
    | 'luaFilter'
    | 'metadata';

export interface OptionSpec {
    key: string;
    aliases: string[];
    name: string;
    description: string;
    valueKind: OptionValueKind;
    /** As in the manual, with optional parts written as alternatives: `NONE|FORMAT`. */
    valuePlaceholder?: string;
    /** What stands between each name and its value, for the names which take one. */
    valueSeparators?: Record<string, 'space' | 'equals'>;
    valueAlternatives?: OptionValueAlternative[];
    values?: string[];
    repeatable?: boolean;
    mapsTo?: OptionField;
}

export interface PandocOptionCatalog {
    options: OptionSpec[];
    inputFormats: string[];
    outputFormats: string[];
    extensionDescriptions: Record<string, string>;
    formatExtensions: Record<string, FormatExtensionSpec[]>;
}

export interface FormatExtensionSpec {
    name: string;
    defaultEnabled: boolean;
}

export interface ProfileOptionRow {
    id: string;
    key: string;
    value: string;
    enabled: boolean;
    role?: 'input';
}

export interface ProfileDraft {
    id: string;
    name: string;
    type: ExportProfile['type'];
    extension: string;
    from: string;
    to: string;
    standalone: boolean;
    resourcePaths: string[];
    luaFilters: string[];
    metadata: Record<string, string>;
    optionRows: ProfileOptionRow[];
    customCommandTemplate: string;
    customShell: boolean;
    openOutputFile?: boolean;
    revealOutputFile?: boolean;
}

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
    severity: ValidationSeverity;
    message: string;
    field?: string;
    rowId?: string;
}

export interface CommandPreview {
    tokens: string[];
    display: string;
}

export type EditablePandocProfile = Extract<ExportProfile, { type: 'pandoc' }>;

export function isPandocDraft(draft: ProfileDraft): draft is ProfileDraft & {
    type: PandocExportProfile['type'];
} {
    return draft.type === 'pandoc';
}
