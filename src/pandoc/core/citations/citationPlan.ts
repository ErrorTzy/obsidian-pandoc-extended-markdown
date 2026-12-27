import { withoutRemovedArgs } from '../args/argRows';
import { findCjkScript, isChineseNote } from '../pdf/noteCharacters';
import { renderExportTemplate } from '../templates/template';
import { readNoteText } from '../utils/noteText';
import { basename, isAbsolutePath, removeExtension } from '../utils/pathUtils';
import { ALL_SOURCES } from './citedKeys';
import { readReferences } from './bibliographyFile';
import { canHaveCitations, readCitationOptions } from './citationOptions';
import { describeSourceProblem, describeStyleProblem } from './citationProblems';
import { findResource } from './resourceSearch';
import { bundledStyleValue, CHINESE_STYLE_ID, findBundledStyle, PANDOC_STYLE } from './styles';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';
import type { PandocProblem } from '../problems/types';
import type { Bibliography } from './bibliographyFile';
import type { CitationLibrary, StyleState } from './citationLibrary';
import type { CitationOptions } from './citationOptions';
import type { SourceSuggestions } from './sourceSuggestion';
import type { SampleLanguage } from './styles';

export interface CitationSettings {
    /** The file with the sources of notes which name none, as a template, or nothing. */
    bibliography: string;
    /** The style of notes and presets which name none, or nothing if it depends on the language. */
    style: string;
    /** The style files which the user has added, as templates. */
    styleFiles: string[];
}

export type CitationOrigin = 'note' | 'preset' | 'settings';

export interface CitationSource {
    /** The path of a file or a web address, or nothing for the property `references`. */
    path?: string;
    name: string;
    origin: CitationOrigin;
    isMissing?: boolean;
}

export interface CitationStyle {
    /** As in settings: a template, or `PANDOC_STYLE`. */
    value: string;
    path: string;
    name: string;
    /** Nothing if the plugin has chosen it. */
    origin?: CitationOrigin;
    /** Another style to which the file only refers, so that this one cannot be used. */
    parent?: string;
}

/** What an export does with the citations of a note. */
export interface CitationPlan {
    /** The keys of the sources which the note cites. */
    keys: string[];
    /** Whether they are formatted. */
    isOn: boolean;
    /** Whether the plugin does this without being told by the preset. */
    isAutomatic: boolean;
    sources: CitationSource[];
    /** A file of the vault with sources of this note, which names none. */
    suggestion?: string;
    /** The keys which are surely in none of the sources. */
    missing: string[];
    style: CitationStyle;
    /** The style without one in the note and the preset, which can be used. */
    defaultStyle: string;
    /** The file with sources from the settings, if it exists. */
    defaultSource?: string;
    /** Whether the note names a style or sources, so that defaults do not matter. */
    noteHas: { style: boolean; sources: boolean };
    language: SampleLanguage;
    /** What the export adds to the options of the preset, as templates. */
    args: string[];
    /** Text which the export adds to the note, for the choice of fonts. */
    addedText: string;
    /** Why the export cannot start. */
    problem?: PandocProblem;
}

export interface CitationPlanRequest {
    profile: ExportProfile;
    variables: ExportVariables;
    /** The text of the note, if it could be read. */
    source?: string;
}

export interface CitationPlanContext {
    settings: CitationSettings;
    library: CitationLibrary;
    pathDelimiter: string;
    /** Finds a file of the vault for a note which names no sources. It belongs to one dialog or export. */
    suggestions?: SourceSuggestions;
    /**
     * Pandoc reads the styles and the filters of the plugin in its folder, where they are written when
     * the export is first used. Every plan waits for them, as an export follows it.
     */
    filesReady?: Promise<void>;
}

const OUTPUT_FILTER = '${luaFilterDir}/CitationOutput.lua';
const CROSSREF_KEY = /^(?:fig|tbl|eq|sec|lst):/;
const WEB_ADDRESS = /^[a-z][a-z\d+.-]+:\/\//i;
/** The place of the list is a block with the name `refs`, in attributes or in HTML. Other names can end like it. */
const LIST_BLOCK = /\{[^{}\n]*#refs[\s}]|<div[^<>\n]*\sid=["']?refs["'\s>]/;
const LAST_HEADING = /(?:^|\n) {0,3}(?:#{1,6}[ \t][^\n]*|[^\n]+\n(?:=+|-+))\s*$/;
const LIST_TITLES: Record<string, string> = {
    zh: '参考文献', ja: '参考文献', ko: '참고문헌', de: 'Literatur', fr: 'Références', es: 'Referencias',
    it: 'Riferimenti bibliografici', nl: 'Referenties', pl: 'Bibliografia', pt: 'Referências', ru: 'Список литературы'
};
/** Words which styles add in these languages, such as “edition”, “and others”, and “page”. */
const STYLE_WORDS: Record<string, string> = {
    zh: '版等译编年月日卷期第页和，（）：；', ja: '版他訳編年月日巻号第頁', ko: '판외역편년월일권호제쪽'
};

/** Decides how the sources of a note are cited, or returns nothing if this is not for the plugin to decide. */
export async function planCitations(
    request: CitationPlanRequest,
    context: CitationPlanContext
): Promise<CitationPlan | undefined> {
    const { profile, source, variables } = request;
    await context.filesReady;
    if (source === undefined || !canHaveCitations(profile, variables)) return undefined;
    const options = readCitationOptions(profile, variables);
    if (options.isHandledElsewhere) return undefined;

    const cited = context.library.readCitedKeys(source, variables.metadata?.nocite);
    const keys = cited.sources.filter(key => !options.hasCrossref || !CROSSREF_KEY.test(key));
    if (keys.length === 0) return undefined;
    return new CitationPlanner(profile, variables, source, options, context).plan(keys, cited.mixedLabels);
}

/** Adds the options for citations to a preset, which itself does not change. */
export function applyCitationPlan(profile: PandocExportProfile, plan: CitationPlan | undefined): PandocExportProfile {
    return plan && plan.args.length > 0 ?
        { ...profile, extraArgs: [...(profile.extraArgs ?? []), ...withoutRemovedArgs(plan.args, profile.withoutArgs)] } :
        profile;
}

/** The text for which a PDF needs fonts. */
export function withCitedText(source: string | undefined, plan: CitationPlan | undefined): string | undefined {
    return source !== undefined && plan?.isOn && plan.addedText ? `${source}\n\n${plan.addedText}\n` : source;
}

/** The style for notes and presets which name none, unless `rejected` is that one. */
export function defaultStyleFor(settings: CitationSettings, isChinese: boolean, rejected?: string): string {
    if (settings.style && settings.style !== rejected) return settings.style;
    return isChinese ? bundledStyleValue(CHINESE_STYLE_ID) : PANDOC_STYLE;
}

class CitationPlanner {
    private readonly bibliographies: Bibliography[] = [];
    /** Whether all sources are known, so that others are surely missing. */
    private isComplete = true;
    /** The property of the note. */
    private readonly language: string;
    private readonly isChinese: boolean;

    constructor(
        private readonly profile: PandocExportProfile,
        private readonly variables: ExportVariables,
        private readonly source: string,
        private readonly options: CitationOptions,
        private readonly context: CitationPlanContext
    ) {
        const lang = variables.metadata?.lang;
        this.language = typeof lang === 'string' ? lang : '';
        this.isChinese = isChineseNote(source, this.language);
    }

    async plan(keys: string[], mixedLabels: string[]): Promise<CitationPlan> {
        const { library, settings } = this.context;
        const { hasCiteproc } = this.options;
        const sources = await this.findSources();
        const missing = this.isComplete && sources.length > 0 ? this.findMissing([...keys, ...mixedLabels]) : [];
        // Without a source of its own, a note can also have an `@name` which is no citation.
        const isForeign = sources.length > 0 && sources.every(({ origin }) => origin === 'settings') &&
            keys.every(key => missing.includes(key));
        const isAutomatic = sources.length > 0 && !isForeign;
        const isOn = hasCiteproc || (isAutomatic && !this.profile.keepsCitations);

        const chosen = await this.findStyle();
        const plan: CitationPlan = {
            keys,
            isOn,
            isAutomatic,
            sources,
            suggestion: sources.length === 0 ? await this.context.suggestions?.find(keys) : undefined,
            missing,
            style: chosen.style,
            defaultStyle: await this.findDefaultStyle(chosen),
            defaultSource: settings.bibliography && await library.exists(this.render(settings.bibliography)) ?
                settings.bibliography :
                undefined,
            noteHas: {
                style: this.options.note.style !== undefined,
                sources: this.options.note.bibliography.length > 0 || this.variables.metadata?.references !== undefined
            },
            language: this.isChinese ? 'zh' : 'en',
            args: [],
            addedText: ''
        };
        if (!isOn) return plan;
        return {
            ...plan,
            args: this.createArgs(plan),
            addedText: this.describeAddedText(keys, chosen.state),
            problem: describeSourceProblem(plan) ?? describeStyleProblem(plan, chosen.state)
        };
    }

    private render(template: string): string {
        return renderExportTemplate(template, this.variables);
    }

    private findResource(path: string): Promise<string | undefined> {
        const { profile, variables } = this;
        const { library, pathDelimiter } = this.context;
        return findResource(path, { profile, variables, library, pathDelimiter });
    }

    /** Those of the preset replace those of the note, as in Pandoc, and those of the settings come last. */
    private async findSources(): Promise<CitationSource[]> {
        const { note, preset } = this.options;
        const { settings } = this.context;
        const sources: CitationSource[] = [];
        const references = this.variables.metadata?.references;
        if (references !== undefined) {
            sources.push({ name: 'the property “references”', origin: 'note' });
            this.addBibliography(readReferences(references));
        }
        const origin = preset.bibliography.length > 0 ? 'preset' : 'note';
        const paths = origin === 'preset' ? preset.bibliography : note.bibliography;
        for (const path of paths) sources.push(await this.readSource(path, origin));
        if (sources.length === 0 && settings.bibliography) {
            sources.push(await this.readSource(this.render(settings.bibliography), 'settings'));
        }
        return sources;
    }

    private async readSource(path: string, origin: CitationOrigin): Promise<CitationSource> {
        const source: CitationSource = { path, name: basename(path), origin };
        if (WEB_ADDRESS.test(path)) {
            this.isComplete = false;
            return source;
        }
        const file = await this.findResource(path);
        const content = file ? await this.context.library.readSources(file) : { state: 'missing' as const };
        this.addBibliography(content.state === 'read' ? content.bibliography : undefined);
        return content.state === 'missing' ? { ...source, isMissing: true } : { ...source, path: file };
    }

    private addBibliography(bibliography: Bibliography | undefined): void {
        if (bibliography) this.bibliographies.push(bibliography);
        else this.isComplete = false;
    }

    private findMissing(keys: string[]): string[] {
        return keys.filter(key => key !== ALL_SOURCES && !this.bibliographies.some(sources => sources.has(key)));
    }

    private async findStyle(): Promise<{ style: CitationStyle; state?: StyleState }> {
        const { note, preset } = this.options;
        const { settings } = this.context;
        const named = preset.style ?? note.style;
        if (named === undefined) {
            const value = defaultStyleFor(settings, this.isChinese);
            return this.readStyle(value, this.render(value), settings.style ? 'settings' : undefined);
        }

        const origin = preset.style === undefined ? 'note' : 'preset';
        const path = await this.findResource(named);
        const value = this.toTemplate(named);
        if (path === undefined && !WEB_ADDRESS.test(named) && !findBundledStyle(value)) {
            // Pandoc also looks for a name in folders of its own, so that only a whole path is surely gone.
            const state = !isAbsolutePath(named) ? 'unknown' : 'missing';
            return { style: { value, path: named, name: nameOf(named), origin }, state: { state } };
        }
        return this.readStyle(value, path ?? named, origin);
    }

    private async readStyle(
        value: string,
        path: string,
        origin?: CitationOrigin
    ): Promise<{ style: CitationStyle; state?: StyleState }> {
        const bundled = findBundledStyle(value);
        if (bundled) return { style: { value, path, name: bundled.name, origin } };
        if (WEB_ADDRESS.test(path)) return { style: { value, path, name: nameOf(path), origin } };

        const state = await this.context.library.readStyle(path);
        const file = state.state === 'read' ? state.file : undefined;
        const style = { value, path, name: file?.title || nameOf(path), origin };
        return { style: { ...style, parent: file?.parent }, state };
    }

    /** The options of a preset come without their variables. */
    private toTemplate(path: string): string {
        return toCitationTemplate(path, this.variables);
    }

    private async findDefaultStyle({ style, state }: { style: CitationStyle; state?: StyleState }): Promise<string> {
        const { library, settings } = this.context;
        const value = defaultStyleFor(settings, this.isChinese);
        const file = findBundledStyle(value) ? undefined : await library.readStyle(this.render(value));
        const isUsable = !file || (file.state === 'read' && !file.file.parent);
        const isRejected = value === style.value && state !== undefined && (state.state !== 'read' || !!style.parent);
        return defaultStyleFor(settings, this.isChinese, isUsable && !isRejected ? undefined : value);
    }

    private createArgs({ sources, style }: CitationPlan): string[] {
        const { settings } = this.context;
        const isSet = style.origin === 'note' || style.origin === 'preset';
        const args = [];
        if (!this.options.hasCiteproc) args.push('--citeproc', ...this.createTitleArgs());
        if (sources.some(({ origin }) => origin === 'settings')) args.push('--bibliography', settings.bibliography);
        if (!isSet && style.value !== PANDOC_STYLE) args.push('--csl', style.value);
        // The last one, as it also removes the paths of these options from the file.
        return [...args, '--lua-filter', OUTPUT_FILTER];
    }

    /** The heading of the list, unless the note ends with one, or has a place for the list. */
    private createTitleArgs(): string[] {
        const { metadata = {} } = this.variables;
        const hasTitle = 'reference-section-title' in metadata || 'reference-section-title' in (this.profile.metadata ?? {});
        if (hasTitle || hasListPlace(this.source)) return [];
        const language = this.language.slice(0, 2).toLowerCase() || (this.isChinese ? 'zh' : 'en');
        // Without the property, the characters of the note tell which Chinese it is, as for its fonts.
        const isTraditional = language === 'zh' && findCjkScript(this.source, this.language) === 'zh-Hant';
        const title = isTraditional ? '參考文獻' : LIST_TITLES[language];
        return ['--metadata', `reference-section-title=${title ?? 'References'}`];
    }

    private describeAddedText(keys: string[], state?: StyleState): string {
        const isAll = keys.includes(ALL_SOURCES);
        const entries = this.bibliographies.flatMap(sources =>
            isAll ? [...sources.values()] : keys.map(key => sources.get(key) ?? ''));
        const styleLanguage = this.findStyleLanguage(state);
        const language = (this.language || styleLanguage).slice(0, 2).toLowerCase();
        // Else formulas and code would hide characters.
        return [...entries, STYLE_WORDS[language] ?? ''].join('\n').replace(/[$`]/g, ' ').replace(/\n+/g, '\n').trim();
    }

    private findStyleLanguage(state?: StyleState): string {
        if (state?.state === 'read') return state.file.language ?? '';
        const { note, preset } = this.options;
        const value = preset.style ?? note.style ?? defaultStyleFor(this.context.settings, this.isChinese);
        return /china-national-standard/.test(value) ? 'zh' : '';
    }
}

/** Whether the note says where its list is, or ends with a heading for it. Code only shows such text. */
function hasListPlace(source: string): boolean {
    const { prose } = readNoteText(source);
    // The note itself ends with the heading, and not with code below it or with code which looks like one.
    return LIST_BLOCK.test(prose) || (LAST_HEADING.test(source) && LAST_HEADING.test(prose));
}

/** Replaces the folders of the plugin and of the vault in a path, so that settings work on other computers. */
export function toCitationTemplate(
    path: string,
    { pluginDir, vaultDir }: Pick<ExportVariables, 'pluginDir' | 'vaultDir'>
): string {
    for (const [name, folder] of [['pluginDir', pluginDir], ['vaultDir', vaultDir]]) {
        if (folder && path.startsWith(folder) && /^[\\/]/.test(path.slice(folder.length))) {
            return `\${${name}}/${path.slice(folder.length + 1).replace(/\\/g, '/')}`;
        }
    }
    return path;
}

function nameOf(path: string): string {
    return removeExtension(basename(path));
}
