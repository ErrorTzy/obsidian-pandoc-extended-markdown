import { Notice } from 'obsidian';

import {
    buildTemplateVariableContext,
    changeCitations,
    ENGINE_ACTIONS,
    findPandoc,
    isCitationAction,
    isEngineAction,
    PandocExportWorkflowService,
    planCitations,
    planExport,
    planOutput,
    planPdf,
    readNoteSource,
    setPdfEngine
} from '../../core';
import { PdfFontModal } from './modals/PdfFontModal';
import { getPandocEnv } from './pandocCalls';
import { solveCitations } from './solveCitations';
import { CitationFiles } from './workspace/citationFiles';
import { FormatFiles } from './workspace/formatFiles';
import { buildFileVariables, getFullPath } from './workspace/exportVariables';
import { removeOldOdtAddon } from './workspace/oldOdtAddon';
import type {
    CitationAction,
    CitationPlan,
    ExportProfile,
    ExportVariables,
    FontScript,
    FormatPlan,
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
    readonly citationFiles: CitationFiles;
    private readonly formatFiles: FormatFiles;

    constructor(plugin: PandocExportPlugin, dependencies: ObsidianPandocGuiDependencies) {
        this.plugin = plugin;
        this.dependencies = dependencies;
        this.citationFiles = new CitationFiles(plugin, dependencies);
        this.formatFiles = new FormatFiles(dependencies.system);
        // Here and not when the plugin starts, as only those who export can have these files.
        void removeOldOdtAddon(plugin, dependencies.system);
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
        return this.planPdfFor({ profile: request.profile, ...this.createRequestContext(request), source });
    }

    /** Decides about the citations of a note. `source` is its text, if it could be read. */
    planCitations(request: PandocExportRequest, source?: string): Promise<CitationPlan | undefined> {
        const { variables } = this.createRequestContext(request);
        return planCitations({ profile: request.profile, variables, source }, this.citationFiles.planContext());
    }

    /** Decides what the type of file needs. `source` is the text of the note, if it could be read. */
    planFormat(request: PandocExportRequest, source?: string): Promise<FormatPlan | undefined> {
        const { variables, env } = this.createRequestContext(request);
        return this.planFormatFor({ profile: request.profile, variables, source, env });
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
            new Notice('This file is not Pandoc.');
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
        const changed = isEngineAction(action) ?
            setPdfEngine(request.profile, ENGINE_ACTIONS[action]) :
            isCitationAction(action) ? await this.solveCitations(request, action) : undefined;
        const isSolved = changed !== undefined || (!isCitationAction(action) &&
            await (action === 'choose-font' ? this.askForFont(request) : this.solveProblem(action)));
        const nextRequest = { ...request, profile: changed ?? request.profile };

        return isSolved ? signal => this.exportFile(nextRequest, signal) : undefined;
    }

    /** Returns the changed preset, or nothing if the user cancels. */
    private async solveCitations(
        request: PandocExportRequest,
        action: CitationAction
    ): Promise<ExportProfile | undefined> {
        const plan = await this.planCitations(request, await this.readSource(request));
        const change = plan && await solveCitations(this.plugin, this.citationFiles, action, plan);
        return change && changeCitations(request.profile, change);
    }

    /** Returns whether the user wants to export again with the chosen font. */
    async askForFont(request: PandocExportRequest): Promise<boolean> {
        const source = await this.readSource(request);
        const { fontLibrary } = this.dependencies;
        // The type of file decides nothing about the fonts.
        const planners = {
            planCitations: (asked: PandocExportRequest, text?: string) => this.planCitations(asked, text),
            planPdf: (asked: PandocExportRequest, text?: string) => this.planPdf(asked, text)
        };
        const plan = async () => (await planExport(planners, request, source)).pdf;
        return new PdfFontModal(this.plugin.app, await plan(), {
            library: fontLibrary,
            onChoose: (script, family) => void this.chooseFont(script, family),
            updatePlan: () => {
                fontLibrary.refresh();
                return plan();
            }
        }).ask();
    }

    private readSource({ currentFile }: PandocExportRequest): Promise<string | undefined> {
        return readNoteSource(this.dependencies.system, getFullPath(this.plugin.app, currentFile.path));
    }

    private createRequestContext(
        request: PandocExportRequest
    ): { variables: ExportVariables; env: Record<string, string> } {
        return planOutput(
            request,
            outputPath => this.createVariableContext(request.currentFile, outputPath),
            this.dependencies.system.platform()
        ).context;
    }

    private planPdfFor(request: Omit<Parameters<typeof planPdf>[0], 'remembered'>): Promise<PdfPlan | undefined> {
        const { fontLibrary: library, system } = this.dependencies;
        return planPdf({ ...request, remembered: this.plugin.settings.pandocExport.pdfFonts }, { system, library });
    }

    private planFormatFor(
        { env, ...request }: Parameters<FormatFiles['plan']>[0] & { env: Record<string, string> }
    ): Promise<FormatPlan | undefined> {
        return this.formatFiles.plan(request, { pandocPath: this.plugin.settings.pandocExport.pandocPath, env });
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
            planCitations: request => planCitations(request, this.citationFiles.planContext()),
            planFormat: request => this.planFormatFor(request),
            drawMath: (path, signal) => this.formatFiles.drawMath(path, signal),
            onPostExportError: (label, error) => {
                console.warn(`Failed to ${label}.`, error);
            }
        });
    }
}
