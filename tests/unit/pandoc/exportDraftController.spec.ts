import { describe, expect, it } from '@jest/globals';

import {
    PandocExportDraftController
} from '../../../src/pandoc/core';
import type {
    ExportProfile,
    ExportVariables
} from '../../../src/pandoc/core';
import { BUNDLED_CATALOG } from './catalogFixture';

const profiles: ExportProfile[] = [{
    id: 'html',
    name: 'HTML',
    type: 'pandoc',
    extension: '.html',
    to: 'html',
    outputPath: '${outputPath}'
}, {
    id: 'docx',
    name: 'DOCX',
    type: 'pandoc',
    extension: '.docx',
    to: 'docx',
    outputPath: '${outputDir}/custom-${currentFileName}.docx'
}];

function createVariables(overrides: Partial<ExportVariables> = {}): ExportVariables {
    return {
        vaultDir: '/vault',
        pluginDir: '/vault/.obsidian/plugins/pem',
        luaFilterDir: '/vault/.obsidian/plugins/pem/lua_filter',
        currentPath: '/vault/note.md',
        currentDir: '/vault',
        currentFileName: 'note',
        currentFileFullName: 'note.md',
        outputPath: '/exports/note.html',
        outputDir: '/exports',
        outputFileName: 'note',
        outputFileFullName: 'note.html',
        outputExtension: '.html',
        attachmentFolderPath: '/vault/assets',
        embedDirs: '/vault/assets',
        fromFormat: 'markdown',
        ...overrides
    };
}

describe('PandocExportDraftController', () => {
    it('initializes draft and output state from the selected profile', () => {
        const controller = createController({ initialProfileId: 'html' });

        expect(controller.currentDraft()).toMatchObject({
            id: 'html',
            type: 'pandoc'
        });
        expect(controller.currentOutputFolder()).toBe('/exports');
        expect(controller.currentOutputFileName()).toBe('note.html');
        expect(controller.currentOverwrite()).toBe(false);
    });

    it('switches profiles and updates the output file extension', () => {
        const controller = createController({ initialProfileId: 'html' });

        controller.selectProfile('docx');

        expect(controller.currentDraft().id).toBe('docx');
        expect(controller.currentOutputFileName()).toBe('note.docx');
    });

    it('resolves the output path through the compiled profile template', () => {
        const controller = createController({ initialProfileId: 'docx' });

        expect(controller.outputPath(createVariables({ outputPath: '/exports/note.docx' })))
            .toBe('/exports/custom-note.docx');
    });

    it('builds command preview and validates the current draft', () => {
        const controller = createController({ initialProfileId: 'html' });

        expect(controller.commandPreview(createVariables()).display).toContain('-t html');
        expect(controller.validationIssues(Object.keys(createVariables()))).toEqual([]);
    });

    it('creates an export request from the current file and output fields', () => {
        const controller = createController({ initialProfileId: 'docx' });

        expect(controller.exportRequest({
            path: '/vault/note.md',
            name: 'note.md',
            basename: 'note'
        })).toMatchObject({
            currentFilePath: '/vault/note.md',
            currentFileName: 'note.md',
            currentFileBaseName: 'note',
            profile: { id: 'docx', outputPath: '${outputDir}/custom-${currentFileName}.docx' },
            outputFolder: '/exports',
            outputFileName: 'note.docx',
            overwrite: false
        });
    });
});

function createController(
    overrides: Partial<ConstructorParameters<typeof PandocExportDraftController>[0]> = {}
): PandocExportDraftController {
    return new PandocExportDraftController({
        profiles,
        catalog: BUNDLED_CATALOG,
        currentFileBaseName: 'note',
        initialOutputFolder: '/exports',
        initialOverwrite: false,
        ...overrides
    });
}
