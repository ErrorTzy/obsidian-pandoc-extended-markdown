import { addTableLines, joinPath, planFormat, REVEAL_FOLDER, runPandoc } from '../../../core';
import { drawMathLikeObsidian } from './obsidianMath';
import type { ExportProfile, ExportVariables, FormatPlan, PandocCallOptions, PandocSystemPort } from '../../../core';

export interface FormatFilesRequest {
    profile: ExportProfile;
    variables: ExportVariables;
    source?: string;
}

const QUERY_TIMEOUT_MS = 15_000;

/** The files of the plugin which some types of files need. They are only written once they are used. */
export class FormatFiles {
    private readonly system: PandocSystemPort;
    private reveal?: Promise<void>;
    private readonly templates = new Map<string, Promise<string | undefined>>();

    constructor(system: PandocSystemPort) {
        this.system = system;
    }

    async plan(request: FormatFilesRequest, options: PandocCallOptions): Promise<FormatPlan | undefined> {
        const { profile, variables } = request;
        const isWord = profile.type === 'pandoc' && /^docx\b/.test(profile.to);
        const wordTemplate = isWord ? await this.findWordTemplate(variables.pluginDir, options) : undefined;
        const plan = planFormat({ ...request, wordTemplate });
        if (plan?.args.some(arg => arg === `revealjs-url=${REVEAL_FOLDER}`)) await this.releaseReveal(variables.pluginDir);
        return plan;
    }

    async drawMath(path: string): Promise<void> {
        const html = await this.system.readText(path);
        const drawn = await drawMathLikeObsidian(html);
        if (drawn !== html) await this.system.writeFile(path, drawn);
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

    /** Is only made once for each Pandoc of a session, and without a message if it fails, as it is not needed. */
    private findWordTemplate(pluginDir: string, options: PandocCallOptions): Promise<string | undefined> {
        const key = options.pandocPath ?? '';
        const known = this.templates.get(key) ?? this.makeWordTemplate(pluginDir, options).catch(error => {
            console.warn('Could not make the Word file with lines for tables.', error);
            return undefined;
        });
        this.templates.set(key, known);
        return known;
    }

    private async makeWordTemplate(pluginDir: string, options: PandocCallOptions): Promise<string | undefined> {
        const { system } = this;
        const callOptions = { ...options, timeoutMs: QUERY_TIMEOUT_MS };
        const version = await runPandoc(system, ['--version'], callOptions);
        const number = /^pandoc\S*\s+([\d.]+)/i.exec(version.stdout)?.[1];
        const userFolder = /^User data directory:\s*(.+?)\s*$/m.exec(version.stdout)?.[1];
        // The user has a file of their own for all documents.
        if (!number || (userFolder && await system.exists(joinPath(userFolder, 'reference.docx')))) return undefined;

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
