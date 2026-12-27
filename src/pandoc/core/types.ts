import type { AfterExport, ExportProfile } from './export/types';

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

/**
 * The UI knows a row by the object, so change it in place. After a draft was replaced (`resetSelected()`,
 * `restoreSelected()`, another preset), the dialog must draw its options anew with `render()`.
 */
export interface ProfileOptionRow {
    /** An option of Pandoc, or any text for the input file. */
    key: string;
    value: string;
    role?: 'input';
}

/** A profile as the dialogs edit it: every option of Pandoc is a row. */
export interface ProfileDraft {
    id: string;
    name: string;
    type: ExportProfile['type'];
    extension: string;
    optionRows: ProfileOptionRow[];
    customCommandTemplate: string;
    customShell: boolean;
    keepsCitations?: true;
    afterExport?: AfterExport;
    withoutPluginSyntax?: true;
    withoutArgs?: string[];
}

export interface ValidationIssue {
    severity: 'error' | 'warning';
    message: string;
}
