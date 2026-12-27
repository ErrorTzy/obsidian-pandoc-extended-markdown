import type { ExportProfile } from '../export/types';

type FieldType = 'text' | 'texts' | 'named texts' | 'switch';

/** What the code reads of a preset without a check. Other fields can be of a newer version, and stay. */
const COMMON_FIELDS: Record<string, FieldType> = { id: 'text', name: 'text', extension: 'text' };
const PANDOC_FIELDS: Record<string, FieldType> = {
    to: 'text', from: 'text', inputPath: 'text', outputPath: 'text', standalone: 'switch',
    resourcePaths: 'texts', luaFilters: 'texts', extraArgs: 'texts', withoutArgs: 'texts', metadata: 'named texts'
};
const CUSTOM_FIELDS: Record<string, FieldType> = { commandTemplate: 'text', shell: 'switch' };
/** A preset is nothing without them. */
const NEEDED_FIELDS = ['id', 'name', 'extension', 'to', 'commandTemplate'];

const EXPECTED: Record<FieldType, string> = {
    text: 'a text',
    texts: 'a list of texts',
    'named texts': 'texts with names',
    switch: 'true or false'
};
const SHOWN_LENGTH = 40;

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether the dialogs and the export can use what is stored as a preset. */
export function isProfile(value: unknown): value is ExportProfile {
    return findProfileProblem(value) === undefined;
}

/** A sentence about the first mistake in a stored preset, for who has written it by hand. */
export function findProfileProblem(value: unknown): string | undefined {
    if (!isRecord(value)) return `${shorten(JSON.stringify(value) ?? String(value))} is not a preset.`;

    const label = describe(value);
    if (value.type !== 'pandoc' && value.type !== 'custom') return `${label}: “type” must be “pandoc” or “custom”.`;
    const fields = { ...COMMON_FIELDS, ...(value.type === 'pandoc' ? PANDOC_FIELDS : CUSTOM_FIELDS) };
    for (const [field, type] of Object.entries(fields)) {
        const stored = value[field];
        const isMissing = stored === undefined || stored === '';
        if (isMissing && NEEDED_FIELDS.includes(field)) return `${label}: “${field}” is missing.`;
        if (stored !== undefined && !hasType(stored, type)) return `${label}: “${field}” must be ${EXPECTED[type]}.`;
    }
    return undefined;
}

function hasType(value: unknown, type: FieldType): boolean {
    const isText = (item: unknown) => typeof item === 'string';
    if (type === 'text') return isText(value);
    if (type === 'switch') return typeof value === 'boolean';
    if (type === 'texts') return Array.isArray(value) && value.every(isText);
    return isRecord(value) && Object.values(value).every(isText);
}

function describe({ id, name }: Record<string, unknown>): string {
    if (typeof name === 'string' && name !== '') return `“${name}”`;
    return typeof id === 'string' && id !== '' ? `The preset with the id “${id}”` : 'A preset without a name';
}

function shorten(text: string): string {
    return text.length > SHOWN_LENGTH ? `${text.slice(0, SHOWN_LENGTH)}…` : text;
}
