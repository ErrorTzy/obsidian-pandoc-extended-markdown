import type { ExportVariables } from '../../../src/pandoc/core/export/types';
import type { ProfileDraft } from '../../../src/pandoc/core/types';

export const VARIABLES: ExportVariables = {
    vaultDir: '/vault',
    pluginDir: '/plugin',
    luaFilterDir: '/plugin/lua_filter',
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
    metadata: {}
};

/** A valid draft for HTML with these rows after the required ones. */
export function createDraft(rows: Array<[key: string, value?: string]> = []): ProfileDraft {
    const required: Array<[string, string]> = [
        ['-f', 'markdown'],
        ['-t', 'html'],
        ['-o', '${outputDir}/${currentFileName}${outputExtension}']
    ];

    return {
        id: 'draft',
        name: 'Draft',
        type: 'pandoc',
        extension: '.html',
        optionRows: [
            { key: 'input file', value: '${currentPath}', role: 'input' },
            ...[...required, ...rows].map(([key, value = '']) => ({ key, value }))
        ],
        customCommandTemplate: '',
        customShell: false
    };
}
