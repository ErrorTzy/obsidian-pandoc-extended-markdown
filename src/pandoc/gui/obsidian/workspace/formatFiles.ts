import { addTableLines, joinPath, planFormat, QUERY_TIMEOUT_MS, REVEAL_FOLDER, runPandoc } from '../../../core';
import { drawMathLikeObsidian } from './obsidianMath';
import type {
    ExportProfile,
    ExportVariables,
    FormatPlan,
    FormulaMemory,
    PandocCallOptions,
    PandocSystemPort
} from '../../../core';

export interface FormatFilesRequest {
    profile: ExportProfile;
    variables: ExportVariables;
    source?: string;
}

/** What `pandoc --version` says, as far as it could be read. */
interface InstalledPandoc {
    version?: string;
    userFolder?: string;
}

const COPY_SUFFIX = '.pem-formulas.tmp';

/** The files of the plugin which some types of files need. They are only written once they are used. */
export class FormatFiles {
    private readonly system: PandocSystemPort;
    private reveal?: Promise<void>;
    private readonly templates = new Map<string, Promise<string | undefined>>();
    private readonly pandocs = new Map<string, Promise<InstalledPandoc>>();
    /** A preview draws the same formulas after every change of an option. */
    private readonly formulas: FormulaMemory = {};

    constructor(system: PandocSystemPort) {
        this.system = system;
    }

    async plan(request: FormatFilesRequest, options: PandocCallOptions): Promise<FormatPlan | undefined> {
        const { profile, variables } = request;
        const isWord = profile.type === 'pandoc' && /^docx\b/.test(profile.to);
        const wordTemplate = isWord ? await this.findWordTemplate(variables.pluginDir, options) : undefined;
        const first = planFormat({ ...request, wordTemplate });
        // Only the option for formulas depends on the version of Pandoc.
        const plan = first?.drawsMath ?
            planFormat({ ...request, wordTemplate, pandocVersion: (await this.askPandoc(options)).version }) :
            first;
        if (plan?.args.some(arg => arg === `revealjs-url=${REVEAL_FOLDER}`)) await this.releaseReveal(variables.pluginDir);
        return plan;
    }

    /**
     * Draws the formulas of the web page `path`. The new page is written beside the file first, so
     * that a failure leaves the page of Pandoc and not a part of the new one.
     */
    async drawMath(path: string, signal?: AbortSignal): Promise<void> {
        const { system } = this;
        const html = await system.readText(path);
        const drawn = await drawMathLikeObsidian(html, { signal, memory: this.formulas });
        if (drawn === html) return;

        const copy = `${path}${COPY_SUFFIX}`;
        try {
            await system.writeFile(copy, drawn);
            await system.renameFile(copy, path);
        } catch (error) {
            await system.remove(copy).catch(() => undefined);
            throw error;
        }
    }

    private releaseReveal(pluginDir: string): Promise<void> {
        this.reveal ??= this.writeReveal(joinPath(pluginDir, 'web', REVEAL_FOLDER)).catch(error => {
            this.reveal = undefined;
            throw error;
        });
        return this.reveal;
    }

    private async writeReveal(folder: string): Promise<void> {
        const { REVEAL_FILES } = await import('./revealFiles');
        for (const [name, content] of REVEAL_FILES) {
            const path = joinPath(folder, name);
            const current = await this.system.exists(path) ? await this.system.readText(path) : undefined;
            if (current !== content) await this.system.writeFile(path, content);
        }
    }

    /** Asks each Pandoc once, as dialogs plan after every change. A failure is asked again. */
    private askPandoc(options: PandocCallOptions): Promise<InstalledPandoc> {
        const key = options.pandocPath ?? '';
        const known = this.pandocs.get(key) ?? this.readPandoc(options);
        this.pandocs.set(key, known);
        void known.then(({ version }) => {
            if (!version && this.pandocs.get(key) === known) this.pandocs.delete(key);
        });
        return known;
    }

    private async readPandoc(options: PandocCallOptions): Promise<InstalledPandoc> {
        const { stdout } = await runPandoc(this.system, ['--version'], { ...options, timeoutMs: QUERY_TIMEOUT_MS });
        return {
            version: /^pandoc\S*\s+([\d.]+)/i.exec(stdout)?.[1],
            userFolder: /^User data directory:\s*(.+?)\s*$/m.exec(stdout)?.[1]
        };
    }

    /**
     * The file is made once for each version of Pandoc, and without a message if that fails, as it is
     * not needed. Whether the user has a file of their own for all documents is asked each time, as
     * it can be new.
     */
    private async findWordTemplate(pluginDir: string, options: PandocCallOptions): Promise<string | undefined> {
        const { version, userFolder } = await this.askPandoc(options);
        if (!version || (userFolder && await this.system.exists(joinPath(userFolder, 'reference.docx')))) return undefined;

        const key = `${options.pandocPath ?? ''} ${version}`;
        const known = this.templates.get(key) ?? this.makeWordTemplate(pluginDir, version, options).catch(error => {
            console.warn('Could not make the Word file with lines for tables.', error);
            return undefined;
        });
        this.templates.set(key, known);
        return known;
    }

    private async makeWordTemplate(pluginDir: string, number: string, options: PandocCallOptions): Promise<string | undefined> {
        const { system } = this;
        const callOptions = { ...options, timeoutMs: QUERY_TIMEOUT_MS };
        const name = `tables-pandoc-${number}.docx`;
        const path = joinPath(pluginDir, 'word', name);
        const template = `\${pluginDir}/word/${name}`;
        if (await system.exists(path)) return template;

        const original = await system.makeTempPath('.docx');
        await system.ensureParentDir(original);
        const args = ['-o', original, '--print-default-data-file=reference.docx'];
        const result = await runPandoc(system, args, callOptions);
        const changed = result.ok ? addTableLines(await system.readBinary(original)) : undefined;
        await system.remove(original);
        if (!changed) return undefined;
        await system.writeFile(path, changed);
        return template;
    }
}
