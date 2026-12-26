import { Notice } from 'obsidian';

import {
    buildTemplateVariableContext,
    findPandoc,
    PandocExportWorkflowService,
    planOutput,
    planPdf,
    readNoteSource,
    removePdfEngine
} from '../../core';
import { PdfFontModal } from './modals/PdfFontModal';
import { getPandocEnv } from './pandocCalls';
import { buildFileVariables, getFullPath } from './workspace/exportVariables';
import type {
    ExportVariables,
    FontScript,
    PandocCurrentFile,
    PandocExportRequest,
    PandocExportResult,
    PandocExportRun,
    PandocPreviewConversion,
    PandocProblemAction,
    PdfPlan
} from '../../core';
import type { ObsidianPandocGuiDependencies } from './dependencies';
import type { PandocExportPlugin } from './exportPlugin';

/** Exports notes of the vault. */
export class PandocExportManager {
    private readonly plugin: PandocExportPlugin;
    private readonly dependencies: ObsidianPandocGuiDependencies;

    constructor(plugin: PandocExportPlugin, dependencies: ObsidianPandocGuiDependencies) {
        this.plugin = plugin;
        this.dependencies = dependencies;
    }

    async exportFile(request: PandocExportRequest, signal?: AbortSignal): Promise<PandocExportResult> {
        const result = await this.createWorkflow().exportFile(request, signal);

        return result.problem ? { ...result, solve: action => this.createSolvedRun(request, action) } : result;
    }

    previewFile(
        request: PandocExportRequest,
        previewOutputPath: string,
        signal?: AbortSignal
    ): Promise<PandocExportResult> {
        return this.createWorkflow().previewFile(request, previewOutputPath, signal);
    }

    convertPreviewFile(request: PandocPreviewConversion, signal?: AbortSignal): Promise<PandocExportResult> {
        const env = getPandocEnv(this.plugin, this.dependencies);
        return this.createWorkflow().convertPreviewFile(request, env, signal);
    }

    /** Chooses the engine and the fonts for a PDF. `source` is the text of the note, if it could be read. */
    planPdf(request: PandocExportRequest, source?: string): Promise<PdfPlan | undefined> {
        const { env, variables } = planOutput(
            request,
            outputPath => this.createVariableContext(request.currentFile, outputPath),
            this.dependencies.system.platform()
        ).context;
        return this.planPdfFor({ profile: request.profile, variables, env, source });
    }

    /** Remembers the font for all notes with this script. */
    chooseFont(script: FontScript, family: string): Promise<void> {
        const settings = this.plugin.settings.pandocExport;
        settings.pdfFonts = { ...settings.pdfFonts, [script]: family };
        return this.plugin.saveSettings();
    }

    /** Does what the user has chosen after a problem of the computer. Returns whether to try again. */
    async solveProblem(action: PandocProblemAction): Promise<boolean> {
        if (action === 'locate-pandoc') return this.locatePandoc();
        this.dependencies.fontLibrary.refresh();
        return action === 'check-again';
    }

    private async locatePandoc(): Promise<boolean> {
        const { desktop, system } = this.dependencies;
        const path = await desktop.chooseFile();
        if (!path) return false;
        const pandoc = await findPandoc(system, { pandocPath: path, env: getPandocEnv(this.plugin, this.dependencies) });
        if (pandoc?.path !== path) {
            new Notice('This file is not pandoc.');
            return false;
        }
        this.plugin.settings.pandocExport.pandocPath = path;
        await this.plugin.saveSettings();
        return true;
    }

    /** For an export without the dialog. The stored preset does not change. */
    private async createSolvedRun(
        request: PandocExportRequest,
        action: PandocProblemAction
    ): Promise<PandocExportRun | undefined> {
        const nextRequest = action === 'use-automatic' ?
            { ...request, profile: removePdfEngine(request.profile) } :
            request;
        const isSolved = action === 'use-automatic' ||
            await (action === 'choose-font' ? this.askForFont(request) : this.solveProblem(action));

        return isSolved ? signal => this.exportFile(nextRequest, signal) : undefined;
    }

    /** Returns whether the user wants to export again with the chosen font. */
    async askForFont(request: PandocExportRequest): Promise<boolean> {
        const { fontLibrary, system } = this.dependencies;
        const { app } = this.plugin;
        const source = await readNoteSource(system, getFullPath(app, request.currentFile.path));

        return new PdfFontModal(app, await this.planPdf(request, source), {
            library: fontLibrary,
            onChoose: (script, family) => void this.chooseFont(script, family)
        }).ask();
    }

    private planPdfFor(request: Omit<Parameters<typeof planPdf>[0], 'remembered'>): Promise<PdfPlan | undefined> {
        const { fontLibrary: library, system } = this.dependencies;
        return planPdf({ ...request, remembered: this.plugin.settings.pandocExport.pdfFonts }, { system, library });
    }

    private createVariableContext(
        currentFile: PandocCurrentFile,
        outputPath: string
    ): { variables: ExportVariables; env: Record<string, string> } {
        const { runtimeEnv, system } = this.dependencies;
        const variables = buildFileVariables(this.plugin, currentFile, outputPath, system.pathDelimiter());
        const { suggestRuntimeEnvVariables } = this.plugin.settings.pandocExport;

        return {
            variables: buildTemplateVariableContext(variables, suggestRuntimeEnvVariables ? runtimeEnv : {}).variables,
            env: getPandocEnv(this.plugin, this.dependencies, variables)
        };
    }

    private createWorkflow(): PandocExportWorkflowService {
        const { desktop, system } = this.dependencies;
        const settings = this.plugin.settings.pandocExport;

        return new PandocExportWorkflowService({
            settings,
            system,
            desktop,
            saveSettings: () => this.plugin.saveSettings(),
            createVariableContext: (currentFile, outputPath) => this.createVariableContext(currentFile, outputPath),
            planPdf: request => this.planPdfFor(request),
            onPostExportError: (label, error) => {
                console.warn(`Failed to ${label}.`, error);
            }
        });
    }
}
