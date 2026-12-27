import { QUERY_TIMEOUT_MS, runPandoc } from '../pandocCall';
import { basename, removeExtension } from '../utils/pathUtils';
import { readBibliographyFile } from './bibliographyFile';
import { readCitedKeys } from './citedKeys';
import { readStyleFile } from './styleFile';
import { readStyleSample, sampleArgs } from './styleSample';
import { bundledSample, findBundledStyle } from './styles';
import type { PandocCallOptions } from '../pandocCall';
import type { PandocSystemPort } from '../ports';
import type { Bibliography, YamlParser } from './bibliographyFile';
import type { CitedKeys } from './citedKeys';
import type { StyleFile } from './styleFile';
import type { StyleSample } from './styleSample';
import type { SampleLanguage } from './styles';

type System = Pick<PandocSystemPort, 'exists' | 'readText' | 'statFile' | 'runProcess' | 'findProgram' | 'platform'>;

/** `unknown` if the file cannot be read, or if it is not surely understood. */
export type SourceFile = { state: 'missing' | 'unknown' } | { state: 'read'; bibliography: Bibliography };
export type StyleState = { state: 'missing' | 'invalid' | 'unknown' } | { state: 'read'; file: StyleFile };

/** A style as a picker shows it. */
export interface StyleEntry {
    /** What settings and presets have: the path of its file as a template, or `PANDOC_STYLE`. */
    value: string;
    name: string;
    /** Who uses it, or where the file is. */
    description: string;
    /** Why it cannot be used. */
    trouble?: string;
    isMissing?: boolean;
}

export interface SampleCall extends PandocCallOptions {
    /** The file of the plugin with a sample note. */
    notePath: string;
}

/** Some disks only know the time of a change in steps of two seconds, so that a later change can have the same. */
const TIME_STEP_MS = 2000;

/** Reads lists of sources and styles, and reads those again which have changed. */
export class CitationLibrary {
    /** What files had when they were read. `stamp` is their size and the time of their last change. */
    private readonly sources = new Map<string, { stamp: string; content: SourceFile }>();
    private lastNote?: { id: string; cited: CitedKeys };
    private readonly samples = new Map<string, Promise<StyleSample | undefined>>();

    constructor(private readonly system: System, private readonly parseYaml: YamlParser) {}

    exists(path: string): Promise<boolean> {
        return this.system.exists(path);
    }

    /** Like `readCitedKeys()`. A dialog asks again after each change of an option, but not of the note. */
    readCitedKeys(source: string, nocite?: unknown): CitedKeys {
        const id = JSON.stringify([nocite, source]);
        if (this.lastNote?.id !== id) this.lastNote = { id, cited: readCitedKeys(source, nocite) };
        return this.lastNote.cited;
    }

    /**
     * Reads a list of sources, and again only after the file has changed, as a dialog asks after every
     * change of an option. A file above `maxBytes` is not read.
     */
    async readSources(path: string, maxBytes = Infinity): Promise<SourceFile> {
        if (!await this.system.exists(path)) {
            this.sources.delete(path);
            return { state: 'missing' };
        }
        const stat = await this.system.statFile(path).catch(() => undefined);
        if (stat && stat.size > maxBytes) return { state: 'unknown' };
        const stamp = stat && `${stat.size} ${stat.modified}`;
        const known = this.sources.get(path);
        if (known && known.stamp === stamp) return known.content;

        const text = await this.readText(path);
        if (typeof text !== 'string') return text;
        const bibliography = readBibliographyFile(path, text, this.parseYaml);
        const content: SourceFile = bibliography ? { state: 'read', bibliography } : { state: 'unknown' };
        if (stamp && Date.now() - stat.modified > TIME_STEP_MS) this.sources.set(path, { stamp, content });
        return content;
    }

    async readStyle(path: string): Promise<StyleState> {
        const text = await this.readText(path);
        if (typeof text !== 'string') return text;
        const file = readStyleFile(text);
        return file ? { state: 'read', file } : { state: 'invalid' };
    }

    /** `path` is `value` without variables. */
    async describeStyle(value: string, path: string): Promise<StyleEntry> {
        const bundled = findBundledStyle(value);
        if (bundled) return { value, name: bundled.name, description: bundled.use };

        const style = await this.readStyle(path);
        const file = style.state === 'read' ? style.file : undefined;
        return {
            value,
            name: file?.title || removeExtension(basename(path)),
            description: path,
            trouble: describeTrouble(style, path),
            isMissing: style.state === 'missing'
        };
    }

    /** What a style makes of a citation. Pandoc is only called for files of the user, once for each. */
    async sample(
        value: string,
        path: string,
        language: SampleLanguage,
        { notePath, ...options }: SampleCall
    ): Promise<StyleSample | undefined> {
        const bundled = findBundledStyle(value);
        if (bundled) return bundledSample(bundled.id, language);

        const text = await this.readText(path);
        // Pandoc would download the style to which such a file refers.
        if (typeof text !== 'string' || readStyleFile(text)?.parent !== undefined) return undefined;
        const key = JSON.stringify([language, text]);
        const sample = this.samples.get(key) ?? this.makeSample(sampleArgs(notePath, path), options);
        this.samples.set(key, sample);
        // The next time Pandoc may be installed.
        if (!await sample) this.samples.delete(key);
        return sample;
    }

    private async makeSample(args: string[], options: PandocCallOptions): Promise<StyleSample | undefined> {
        const result = await runPandoc(this.system, args, { timeoutMs: QUERY_TIMEOUT_MS, ...options });
        try {
            return result.ok ? readStyleSample(result.stdout) : undefined;
        } catch {
            return undefined;
        }
    }

    private async readText(path: string): Promise<string | { state: 'missing' | 'unknown' }> {
        if (!await this.system.exists(path)) return { state: 'missing' };
        try {
            return await this.system.readText(path);
        } catch {
            return { state: 'unknown' };
        }
    }
}

function describeTrouble(style: StyleState, path: string): string | undefined {
    if (style.state !== 'read') {
        if (style.state === 'missing') return `The file “${basename(path)}” is gone.`;
        return style.state === 'invalid' ? 'This file is not a citation style.' : 'This file cannot be read.';
    }
    const { parent } = style.file;
    return parent && `This file only refers to the style “${parent}”. Add the file of that one.`;
}
