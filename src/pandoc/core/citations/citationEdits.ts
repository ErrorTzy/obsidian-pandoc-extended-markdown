import { readCitationArgument, readMetadata } from './citationOptions';
import { PANDOC_STYLE } from './styles';
import type { ExportProfile, PandocExportProfile } from '../export/types';
import type { ProfileDraft, ProfileOptionRow } from '../types';
import type { CitationArgument } from './citationOptions';
import type { CitationPlan } from './citationPlan';

type Option = CitationArgument['name'];

const CITEPROC_KEYS = ['--citeproc', '-C'];

/** What the user wants of the citations of one export. Nothing has changed without a value. */
export interface CitationChange {
    isOn?: boolean;
    /** The path of a file as a template. */
    source?: string;
    style?: string;
}

/** Changes a preset which is being edited. What would be used anyway gets no option. */
export function changeDraftCitations(draft: ProfileDraft, change: CitationChange, plan: CitationPlan): void {
    const { defaultSource, defaultStyle, isAutomatic, noteHas, style } = plan;
    if (change.isOn !== undefined) {
        const hasOption = draft.optionRows.some(row => readRow(row) === 'citeproc');
        draft.keepsCitations = change.isOn ? undefined : true;
        if (!change.isOn) replaceRows(draft, 'citeproc', []);
        else if (!hasOption && !isAutomatic) replaceRows(draft, 'citeproc', [{ key: '--citeproc', value: '' }]);
    }
    if (change.source !== undefined) {
        const isDefault = change.source === defaultSource && !noteHas.sources;
        replaceRows(draft, 'bibliography', isDefault ? [] : sourceRows(change.source));
    }
    if (change.style !== undefined) {
        const isBroken = plan.problem !== undefined && style.origin === 'settings';
        const isDefault = change.style === defaultStyle && !noteHas.style && !isBroken;
        replaceRows(draft, 'csl', isDefault ? [] : styleRows(change.style));
    }
}

/** The style which a preset names, or nothing. */
export function readDraftStyle({ optionRows }: ProfileDraft): string | undefined {
    const arguments_ = optionRows.map(readRowArgument).filter(({ name }) => name === 'csl');
    return arguments_[arguments_.length - 1]?.value;
}

/** Without a style, it is that of the note or of the settings. */
export function setDraftStyle(draft: ProfileDraft, style: string | undefined): void {
    replaceRows(draft, 'csl', style ? styleRows(style) : []);
}

/** Changes a copy of a stored preset. */
export function changeCitations(profile: ExportProfile, change: CitationChange): ExportProfile {
    if (profile.type !== 'pandoc') return profile;
    let changed = profile;
    if (change.isOn === false) changed = { ...withRows(changed, 'citeproc', []), keepsCitations: true };
    if (change.source !== undefined) changed = withRows(changed, 'bibliography', sourceRows(change.source));
    if (change.style !== undefined) changed = withRows(changed, 'csl', styleRows(change.style));
    return changed;
}

function sourceRows(path: string): ProfileOptionRow[] {
    return [{ key: '--bibliography', value: path }];
}

/** Pandoc’s own style has no file. This makes Pandoc ignore a style which the note names. */
function styleRows(style: string): ProfileOptionRow[] {
    return [style === PANDOC_STYLE ? { key: '-M', value: 'csl=false' } : { key: '--csl', value: style }];
}

function replaceRows(draft: ProfileDraft, option: Option, rows: ProfileOptionRow[]): void {
    draft.optionRows = [...draft.optionRows.filter(row => readRow(row) !== option), ...rows];
}

function readRow(row: ProfileOptionRow): Option {
    return readRowArgument(row).name;
}

function readRowArgument({ key, value }: ProfileOptionRow): Pick<CitationArgument, 'name' | 'value'> {
    const name = key.trim();
    if (!name.startsWith('-')) return { name: 'other', value: '' };
    if (CITEPROC_KEYS.includes(name)) return { name: 'citeproc', value: '' };
    return readCitationArgument(name.includes('=') ? [name] : [name, value.trim()], 0);
}

function withRows(profile: PandocExportProfile, option: Option, rows: ProfileOptionRow[]): PandocExportProfile {
    const args = profile.extraArgs ?? [];
    const kept: string[] = [];
    for (let index = 0; index < args.length;) {
        const { length, name } = readCitationArgument(args, index);
        if (name !== option) kept.push(...args.slice(index, index + length));
        index += length;
    }
    const metadata = Object.entries(profile.metadata ?? {})
        .filter(([key, value]) => readMetadata(`${key}=${value}`).name !== option);
    return {
        ...profile,
        metadata: metadata.length > 0 ? Object.fromEntries(metadata) : undefined,
        extraArgs: [...kept, ...rows.flatMap(({ key, value }) => [key, value])]
    };
}
